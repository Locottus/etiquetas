'use strict';

const { randomUUID, createHash } = require('node:crypto');
const { effectiveCapabilities } = require('@esl-v2/provider-sdk');
const Ajv = require('ajv');
const { productFingerprint, fromRow } = require('./product-fingerprint');
const { SpreadsheetError, parseProductRows, parseLabelRows, MAX_ERRORS_REPORTED } = require('./spreadsheet-import');

class ProvisioningError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ProvisioningError';
    this.status = status;
    this.code = code;
  }
}

const IMPORT_PRODUCT_CAP = 20000;
const FILE_IMPORT_MAX_ROWS = Number(process.env.V2_IMPORT_MAX_ROWS) > 0 ? Number(process.env.V2_IMPORT_MAX_ROWS) : 5000;
// The global JSON body limit is 1 MB, so base64 uploads must stay well below it.
const MEDIA_MAX_BYTES = 512 * 1024;

function detectImageType(buffer) {
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  return null;
}

// Onboards real provider connections: credentials, store mapping and catalogue/label import.
// All reads and writes are scoped by company_id; secrets never leave the secret store.
function createProvisioningService({ prisma, secretStore, registry, productSync = null }) {
  const validator = new Ajv({ strict: false });
  const adapterFor = (adapterKey) => {
    const adapter = registry.list().find((item) => item.adapterKey === adapterKey && item.simulated !== true);
    if (!adapter) throw new ProvisioningError(409, 'ADAPTER_NOT_INSTALLED', 'No real adapter is installed for this provider.');
    return adapter;
  };

  async function loadConnection(companyId, connectionId) {
    const connection = await prisma.eslConnections.findUnique({
      where: { id_company_id: { id: connectionId, company_id: companyId } },
      include: { EslProviders: true },
    });
    if (!connection) throw new ProvisioningError(404, 'CONNECTION_NOT_FOUND', 'Connection not found.');
    return connection;
  }

  const context = (connection) => ({
    id: connection.id, companyId: connection.company_id, secretVersion: connection.secret_version, config: connection.config ?? {},
  });

  async function assignmentCapability(companyId, connectionId, name) {
    if (!connectionId) return { enabled: false, adapter: null };
    const connection = await loadConnection(companyId, connectionId);
    const adapter = registry.list().find((entry) => entry.adapterKey === connection.EslProviders.adapter_key && entry.simulated !== true);
    return { adapter, enabled: connection.status === 'active' && connection.EslProviders.active
      && effectiveCapabilities(adapter, connection.EslProviders.capabilities, connection.capability_overrides)[name] === true };
  }

  const validateConfiguration = (adapter, config, secret) => {
    if (!validator.validate(adapter.configSchema ?? { type: 'object' }, config)
      || !validator.validate(adapter.secretSchema ?? { type: 'object' }, secret)) {
      throw new ProvisioningError(400, 'PROVIDER_CONFIG_INVALID', 'Configuration does not match the installed adapter schema.');
    }
    try { adapter.validateConfiguration?.(config); }
    catch { throw new ProvisioningError(400, 'PROVIDER_CONFIG_INVALID', 'Configuration is not accepted by the installed adapter.'); }
  };

  async function validateIdentity(connection, adapter, config) {
    const identity = adapter.connectionIdentity ?? ((value) => value);
    if (JSON.stringify(identity(connection.config ?? {})) === JSON.stringify(identity(config))) return;
    const occupied = await prisma.eslStoreMappings.findFirst({ where: { connection_id: connection.id, company_id: connection.company_id } });
    const label = await prisma.labels.findFirst({ where: { connection_id: connection.id, company_id: connection.company_id } });
    if (occupied || label) throw new ProvisioningError(409, 'CONNECTION_IDENTITY_LOCKED', 'Create a new connection to change an account that already owns inventory.');
  }

  async function loadStoreTarget(companyId, connectionId, storeId) {
    const connection = await loadConnection(companyId, connectionId);
    const mapping = await prisma.eslStoreMappings.findFirst({
      where: { connection_id: connectionId, company_id: companyId, store_id: storeId, status: 'active' },
    });
    if (!mapping) throw new ProvisioningError(409, 'STORE_MAPPING_MISSING', 'Map the store to the connection before importing.');
    return { connection, mapping };
  }

  const fileGuard = (parse) => {
    try { return parse(); } catch (error) {
      if (error instanceof SpreadsheetError) throw new ProvisioningError(400, error.code, error.message);
      throw error;
    }
  };

  // Remembers that the provider holds this exact product so binds can skip republishing it.
  // Best effort: a missing or conflicting mapping only means the next bind publishes first.
  async function rememberPublished(connection, adapter, product, externalStoreId, expectedExternalId = null) {
    let externalId;
    try { externalId = adapter.externalProductId?.(product); } catch { return false; }
    if (!externalId || (expectedExternalId !== null && externalId !== expectedExternalId)) return false;
    const metadata = { simulated: false, fingerprint: productFingerprint(product, externalStoreId) };
    try {
      await prisma.eslResourceMappings.upsert({
        where: { connection_id_resource_type_local_id_external_store_id: { connection_id: connection.id, resource_type: 'product', local_id: product.id, external_store_id: externalStoreId } },
        create: {
          id: randomUUID(), company_id: connection.company_id, connection_id: connection.id, resource_type: 'product',
          local_id: product.id, external_id: externalId, external_store_id: externalStoreId, metadata,
        },
        update: { external_id: externalId, external_store_id: externalStoreId, metadata, updated_at: new Date() },
      });
      return true;
    } catch {
      return false;
    }
  }

  const audit = (connection, { eventType, actor, correlationId, after }) => prisma.eslConnectionAuditLogs.create({
    data: {
      id: randomUUID(), connection_id: connection.id, company_id: connection.company_id, event_type: eventType,
      actor_user_id: actor?.id ?? null, actor_role: actor?.role ?? null, after_snapshot: after ?? null,
      correlation_id: correlationId ?? 'system',
    },
  });

  async function runTest(connection, { activate = false } = {}) {
    const adapter = adapterFor(connection.EslProviders.adapter_key);
    const result = await adapter.testConnection({ connection: context(connection) });
    const ready = result.status === 'ready';
    await prisma.eslConnections.update({
      where: { id_company_id: { id: connection.id, company_id: connection.company_id } },
      data: {
        status: connection.status === 'disabled' && !activate ? 'disabled' : ready ? 'active' : 'action_required',
        last_test_at: new Date(), last_test_status: result.status, last_error_code: ready ? null : result.errorCode ?? 'TEST_FAILED',
      },
    });
    return { status: result.status, errorCode: result.errorCode ?? null };
  }

  return Object.freeze({
    listAdapters() {
      return registry.list().filter((item) => item.simulated !== true).map(({ adapterKey, version, capabilities, configSchema, secretSchema }) => ({
        adapterKey, version, capabilities, configSchema, secretSchema,
      }));
    },

    async connectionProviders() {
      const providers = await prisma.eslProviders.findMany({ where: { active: true } });
      return providers.flatMap((provider) => {
        const adapter = registry.list().find((entry) => entry.adapterKey === provider.adapter_key && entry.simulated !== true);
        return adapter ? [{ code: provider.code, displayName: provider.display_name, adapterKey: adapter.adapterKey,
          configSchema: adapter.configSchema ?? { type: 'object' }, secretSchema: adapter.secretSchema ?? { type: 'object' } }] : [];
      });
    },

    // Registers a provider row for an installed real adapter; capabilities come from the adapter itself.
    async registerProvider({ code, displayName, adapterKey, actor }) {
      const adapter = adapterFor(adapterKey);
      try {
        const provider = await prisma.eslProviders.create({
          data: {
            id: randomUUID(), code, display_name: displayName, adapter_key: adapter.adapterKey,
            adapter_version: adapter.version ?? '1.0.0',
            config_schema: adapter.configSchema ?? { type: 'object', additionalProperties: false },
            secret_schema: adapter.secretSchema ?? { type: 'object', additionalProperties: false },
            capabilities: adapter.capabilities, active: true,
          },
        });
        return { id: provider.id, code, displayName, adapterKey: adapter.adapterKey, capabilities: adapter.capabilities, enabled: true, registeredBy: actor?.id ?? null };
      } catch (error) {
        if (error?.code === 'P2002') throw new ProvisioningError(409, 'PROVIDER_ALREADY_EXISTS', 'Provider code is already registered.');
        throw error;
      }
    },
    async createConnection({ companyId, providerCode, name, config = {}, password, secret, actor, correlationId }) {
      const provider = await prisma.eslProviders.findUnique({ where: { code: providerCode } });
      if (!provider || !provider.active) throw new ProvisioningError(404, 'PROVIDER_NOT_FOUND', 'Provider not found or disabled.');
      const adapter = adapterFor(provider.adapter_key);
      const credentials = secret ?? { password };
      validateConfiguration(adapter, config, credentials);
      const company = await prisma.companies.findFirst({ where: { id: companyId, status: 'active' } });
      if (!company) throw new ProvisioningError(404, 'COMPANY_NOT_FOUND', 'Company not found.');

      const id = randomUUID();
      try {
        await prisma.eslConnections.create({
          data: { id, company_id: companyId, provider_id: provider.id, name, status: 'pending', config, created_by: actor?.id ?? null },
        });
      } catch (error) {
        if (error?.code === 'P2002') throw new ProvisioningError(409, 'CONNECTION_NAME_TAKEN', 'A connection with this name already exists.');
        throw error;
      }
      await secretStore.save({ connectionId: id, companyId, secret: credentials, updatedBy: actor?.id });
      const connection = await loadConnection(companyId, id);
      const test = await runTest(connection);
      await audit(connection, { eventType: 'connection_created', actor, correlationId, after: { name, status: test.status } });
      return { id, name, test };
    },

    async rotateSecret({ companyId, connectionId, password, actor, correlationId }) {
      const existing = await loadConnection(companyId, connectionId);
      const { secretVersion } = await secretStore.save({ connectionId, companyId, secret: { password }, updatedBy: actor?.id });
      const connection = await loadConnection(companyId, connectionId);
      const test = await runTest(connection);
      await audit(existing, { eventType: 'secret_rotated', actor, correlationId, after: { secretVersion, status: test.status } });
      return { secretVersion, test };
    },

    // Secret-free view for the admin maintenance screen (the V1 "provider settings" equivalent).
    async listConnections({ companyId }) {
      const rows = await prisma.eslConnections.findMany({
        where: { company_id: companyId }, include: { EslProviders: true }, orderBy: { created_at: 'asc' },
      });
      return rows.map((row) => ({
        id: row.id, name: row.name, providerCode: row.EslProviders.code, status: row.status,
        config: Object.fromEntries(Object.keys(registry.list().find((adapter) => adapter.adapterKey === row.EslProviders.adapter_key)?.configSchema?.properties ?? {})
          .filter((key) => Object.hasOwn(row.config ?? {}, key)).map((key) => [key, row.config[key]])),
        account: row.config?.account ?? null, baseUrl: row.config?.baseUrl ?? null,
        secretVersion: row.secret_version, lastTestAt: row.last_test_at, lastTestStatus: row.last_test_status,
        lastErrorCode: row.last_error_code,
      }));
    },

    // Updates account/baseUrl and, optionally, the password. A blank password keeps the stored one but
    // still bumps the secret version so cached provider tokens for the old account are discarded.
    async updateCredentials({ companyId, connectionId, account, baseUrl, password, actor, correlationId }) {
      const existing = await loadConnection(companyId, connectionId);
      const config = { ...(existing.config ?? {}) };
      if (account !== undefined) config.account = account;
      if (baseUrl !== undefined) { if (baseUrl) config.baseUrl = baseUrl; else delete config.baseUrl; }
      let secret = password ? { password } : await secretStore.load({ connectionId, companyId });
      if (!secret) throw new ProvisioningError(409, 'SECRET_MISSING', 'No stored password; provide one.');
      const adapter = adapterFor(existing.EslProviders.adapter_key);
      validateConfiguration(adapter, config, secret);
      await validateIdentity(existing, adapter, config);
      await prisma.eslConnections.update({
        where: { id_company_id: { id: connectionId, company_id: companyId } }, data: { config, updated_at: new Date() },
      });
      const { secretVersion } = await secretStore.save({ connectionId, companyId, secret, updatedBy: actor?.id });
      secret = null;
      const test = await runTest(await loadConnection(companyId, connectionId));
      await audit(existing, {
        eventType: 'credentials_updated', actor, correlationId,
        after: { account: config.account, baseUrl: config.baseUrl ?? null, passwordChanged: Boolean(password), secretVersion, status: test.status },
      });
      return { secretVersion, test };
    },

    async updateConfiguration({ companyId, connectionId, config, secret = {}, actor, correlationId }) {
      const connection = await loadConnection(companyId, connectionId);
      const adapter = adapterFor(connection.EslProviders.adapter_key);
      const credentials = { ...await secretStore.load({ companyId, connectionId }), ...secret };
      validateConfiguration(adapter, config, credentials);
      await validateIdentity(connection, adapter, config);
      await prisma.eslConnections.update({ where: { id_company_id: { id: connectionId, company_id: companyId } }, data: { config, updated_at: new Date() } });
      const { secretVersion } = await secretStore.save({ connectionId, companyId, secret: credentials, updatedBy: actor?.id });
      const test = await runTest(await loadConnection(companyId, connectionId));
      await audit(connection, { eventType: 'configuration_updated', actor, correlationId, after: { secretVersion, status: test.status } });
      return { secretVersion, test };
    },

    async setConnectionState({ companyId, connectionId, enabled, actor, correlationId }) {
      const connection = await loadConnection(companyId, connectionId);
      if (enabled && !connection.EslProviders.active) throw new ProvisioningError(409, 'PROVIDER_NOT_ENABLED', 'Provider is disabled.');
      const test = enabled ? await runTest(connection, { activate: true }) : null;
      if (!enabled) await prisma.eslConnections.update({ where: { id_company_id: { id: connectionId, company_id: companyId } }, data: { status: 'disabled', updated_at: new Date() } });
      await audit(connection, { eventType: enabled ? 'connection_enabled' : 'connection_disabled', actor, correlationId, after: { enabled, status: test?.status ?? 'disabled' } });
      return { status: test?.status ?? 'disabled' };
    },

    async testConnection({ companyId, connectionId }) {
      return runTest(await loadConnection(companyId, connectionId));
    },

    async discoverStores({ companyId, connectionId }) {
      const connection = await loadConnection(companyId, connectionId);
      const stores = await adapterFor(connection.EslProviders.adapter_key).listStores({ connection: context(connection) });
      const mappings = await prisma.eslStoreMappings.findMany({ where: { connection_id: connectionId, company_id: companyId } });
      const mapped = new Map(mappings.map((mapping) => [mapping.external_id, mapping.store_id]));
      return stores.map((store) => ({ ...store, storeId: mapped.get(store.externalId) ?? null }));
    },

    async mapStore({ companyId, connectionId, externalStoreId, storeId, name, actor, correlationId }) {
      const connection = await loadConnection(companyId, connectionId);
      const discovered = await adapterFor(connection.EslProviders.adapter_key).listStores({ connection: context(connection) });
      const external = discovered.find((store) => store.externalId === externalStoreId);
      if (!external) throw new ProvisioningError(404, 'EXTERNAL_STORE_NOT_FOUND', 'The provider does not expose this store.');

      const existing = await prisma.eslStoreMappings.findFirst({
        where: { connection_id: connectionId, company_id: companyId, external_id: externalStoreId },
      });
      if (existing) {
        if (storeId && existing.store_id !== storeId) throw new ProvisioningError(409, 'STORE_MAPPING_ALREADY_ASSIGNED', 'The external store is already assigned; inventory must be migrated explicitly.');
        await prisma.eslStoreMappings.update({ where: { id: existing.id }, data: { status: 'active', updated_at: new Date() } });
        return { storeId: existing.store_id, externalStoreId };
      }
      const code = `${connection.EslProviders.code}-${externalStoreId}`.slice(0, 80);
      const store = storeId ? await prisma.stores.findFirst({ where: { id: storeId, company_id: companyId, status: 'active' } }) : await prisma.stores.upsert({
        where: { company_id_code: { company_id: companyId, code } },
        update: {},
        create: { id: randomUUID(), company_id: companyId, code, name: name || external.name },
      });
      if (!store) throw new ProvisioningError(404, 'STORE_NOT_FOUND', 'Active company store not found.');
      await prisma.eslStoreMappings.create({
        data: { id: randomUUID(), company_id: companyId, connection_id: connectionId, store_id: store.id, external_id: externalStoreId },
      });
      await audit(connection, { eventType: 'store_mapped', actor, correlationId, after: { storeId: store.id, externalStoreId } });
      return { storeId: store.id, externalStoreId };
    },

    // Mirrors the provider's access points for a mapped store (read-only; marks missing ones offline).
    async syncAccessPoints({ companyId, connectionId, storeId, actor, correlationId }) {
      const connection = await loadConnection(companyId, connectionId);
      const adapter = adapterFor(connection.EslProviders.adapter_key);
      if (typeof adapter.listAccessPoints !== 'function' || adapter.capabilities?.accessPoints !== true) {
        throw new ProvisioningError(409, 'CAPABILITY_NOT_SUPPORTED', 'This provider does not expose access points.');
      }
      const mapping = await prisma.eslStoreMappings.findFirst({
        where: { connection_id: connectionId, company_id: companyId, store_id: storeId, status: 'active' },
      });
      if (!mapping) throw new ProvisioningError(409, 'STORE_MAPPING_MISSING', 'Map the store to the connection first.');

      const remote = await adapter.listAccessPoints({ connection: context(connection), externalStoreId: mapping.external_id });
      const now = new Date();
      for (const ap of remote) {
        const data = {
          external_id: ap.externalId, name: ap.name, model: ap.model, serial_number: ap.serialNumber, online: ap.online,
          operstate: ap.operstate, comment: ap.comment, payload: ap.raw ?? {}, synced_at: now, updated_at: now,
          ...(ap.online ? { last_seen_at: now } : {}),
        };
        await prisma.eslAccessPoints.upsert({
          where: { connection_id_store_id_mac: { connection_id: connectionId, store_id: storeId, mac: ap.mac } },
          update: data,
          create: { id: randomUUID(), company_id: companyId, connection_id: connectionId, store_id: storeId, mac: ap.mac, last_seen_at: ap.online ? now : null, ...data },
        });
      }
      const macs = remote.map((ap) => ap.mac);
      const stale = await prisma.eslAccessPoints.updateMany({
        where: { company_id: companyId, connection_id: connectionId, store_id: storeId, mac: { notIn: macs }, online: true },
        data: { online: false, updated_at: now },
      });
      await audit(connection, { eventType: 'access_points_synced', actor, correlationId, after: { storeId, count: remote.length, markedOffline: stale.count } });
      return { synced: remote.length, markedOffline: stale.count };
    },

    async listAccessPoints({ companyId, storeId, connectionId }) {
      const assignment = await assignmentCapability(companyId, connectionId, 'accessPointAssignment');
      const rows = await prisma.eslAccessPoints.findMany({
        where: { company_id: companyId, ...(storeId ? { store_id: storeId } : {}), ...(connectionId ? { connection_id: connectionId } : {}) },
        orderBy: [{ name: 'asc' }, { mac: 'asc' }],
      });
      return rows.map((row) => ({
        id: row.id, connectionId: row.connection_id, storeId: row.store_id, externalId: row.external_id, mac: row.mac, name: row.name,
        model: row.model, serialNumber: row.serial_number, online: row.online, operstate: row.operstate, comment: row.comment,
        assignable: assignment.enabled && row.online,
        lastSeenAt: row.last_seen_at, syncedAt: row.synced_at,
      }));
    },

    // Mirrors the provider's template catalogue for a mapped store (read-only; vanished ones are disabled).
    async syncTemplates({ companyId, connectionId, storeId, actor, correlationId }) {
      const connection = await loadConnection(companyId, connectionId);
      const adapter = adapterFor(connection.EslProviders.adapter_key);
      if (typeof adapter.listTemplates !== 'function' || adapter.capabilities?.templates !== true) {
        throw new ProvisioningError(409, 'CAPABILITY_NOT_SUPPORTED', 'This provider does not expose templates.');
      }
      const mapping = await prisma.eslStoreMappings.findFirst({
        where: { connection_id: connectionId, company_id: companyId, store_id: storeId, status: 'active' },
      });
      if (!mapping) throw new ProvisioningError(409, 'STORE_MAPPING_MISSING', 'Map the store to the connection first.');

      const remote = await adapter.listTemplates({ connection: context(connection), externalStoreId: mapping.external_id });
      const now = new Date();
      for (const template of remote) {
        const data = {
          name: template.name, scene_number: template.sceneNumber, hardware_type: template.hardwareType, size: template.size,
          resolution: template.resolution, attr_category: template.attrCategory, attr_name: template.attrName,
          item_count: template.itemCount, enabled: template.enabled, payload: template.raw ?? {}, synced_at: now, updated_at: now,
        };
        await prisma.eslTemplates.upsert({
          where: { connection_id_store_id_external_id: { connection_id: connectionId, store_id: storeId, external_id: template.externalId } },
          update: data,
          create: { id: randomUUID(), company_id: companyId, connection_id: connectionId, store_id: storeId, external_id: template.externalId, ...data },
        });
      }
      const stale = await prisma.eslTemplates.updateMany({
        where: { company_id: companyId, connection_id: connectionId, store_id: storeId, external_id: { notIn: remote.map((t) => t.externalId) }, enabled: true },
        data: { enabled: false, updated_at: now },
      });
      await audit(connection, { eventType: 'templates_synced', actor, correlationId, after: { storeId, count: remote.length, disabled: stale.count } });
      return { synced: remote.length, disabled: stale.count };
    },

    async listTemplates({ companyId, storeId, connectionId }) {
      const assignment = await assignmentCapability(companyId, connectionId, 'templateAssignment');
      const rows = await prisma.eslTemplates.findMany({
        where: { company_id: companyId, ...(storeId ? { store_id: storeId } : {}), ...(connectionId ? { connection_id: connectionId } : {}) },
        orderBy: [{ name: 'asc' }, { external_id: 'asc' }],
      });
      return rows.map((row) => ({
        id: row.id, connectionId: row.connection_id, storeId: row.store_id, externalId: row.external_id, name: row.name,
        sceneNumber: row.scene_number, hardwareType: row.hardware_type, size: row.size, resolution: row.resolution,
        attrCategory: row.attr_category, attrName: row.attr_name, itemCount: row.item_count, enabled: row.enabled, syncedAt: row.synced_at,
        assignable: assignment.enabled && row.enabled && (!assignment.adapter.supportedTemplateScenes || assignment.adapter.supportedTemplateScenes.includes(row.scene_number)),
      }));
    },

    // Uploads a product picture to the provider and records only the returned reference.
    async uploadProductImage({ companyId, connectionId, storeId, barCode, picNum, contentType, dataBase64, actor, correlationId }) {
      if (typeof dataBase64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(dataBase64)) {
        throw new ProvisioningError(400, 'MEDIA_INVALID', 'Image must be base64 encoded.');
      }
      const buffer = Buffer.from(dataBase64, 'base64');
      if (buffer.length === 0 || buffer.length > MEDIA_MAX_BYTES) {
        throw new ProvisioningError(413, 'MEDIA_TOO_LARGE', `Image must be between 1 byte and ${MEDIA_MAX_BYTES} bytes.`);
      }
      const detected = detectImageType(buffer);
      if (!detected || detected !== contentType) {
        throw new ProvisioningError(415, 'MEDIA_TYPE_UNSUPPORTED', 'Only PNG or JPEG images whose content matches the declared type are accepted.');
      }

      const connection = await loadConnection(companyId, connectionId);
      const adapter = adapterFor(connection.EslProviders.adapter_key);
      if (typeof adapter.uploadProductImage !== 'function' || adapter.capabilities?.media !== true) {
        throw new ProvisioningError(409, 'CAPABILITY_NOT_SUPPORTED', 'This provider does not accept media uploads.');
      }
      const mapping = await prisma.eslStoreMappings.findFirst({
        where: { connection_id: connectionId, company_id: companyId, store_id: storeId, status: 'active' },
      });
      if (!mapping) throw new ProvisioningError(409, 'STORE_MAPPING_MISSING', 'Map the store to the connection first.');

      const result = await adapter.uploadProductImage({
        connection: context(connection), externalStoreId: mapping.external_id, barCode, picNum,
        file: { buffer, contentType: detected, filename: `${barCode}.${detected === 'image/png' ? 'png' : 'jpg'}` },
      });
      const media = await prisma.eslMedia.create({
        data: {
          id: randomUUID(), company_id: companyId, connection_id: connectionId, store_id: storeId, kind: 'product_image',
          product_code: barCode, media_path: result.mediaPath, content_type: detected, size_bytes: buffer.length,
          sha256: createHash('sha256').update(buffer).digest('hex'), uploaded_by: actor?.id ?? null,
        },
      });
      await audit(connection, { eventType: 'media_uploaded', actor, correlationId, after: { mediaId: media.id, storeId, barCode, sizeBytes: buffer.length } });
      return { id: media.id, mediaPath: result.mediaPath, contentType: detected, sizeBytes: buffer.length };
    },

    async listMedia({ companyId, storeId, connectionId }) {
      const rows = await prisma.eslMedia.findMany({
        where: { company_id: companyId, ...(storeId ? { store_id: storeId } : {}), ...(connectionId ? { connection_id: connectionId } : {}) }, orderBy: { created_at: 'desc' }, take: 200,
      });
      return rows.map((row) => ({
        id: row.id, connectionId: row.connection_id, storeId: row.store_id, kind: row.kind, productCode: row.product_code,
        mediaPath: row.media_path, contentType: row.content_type, sizeBytes: row.size_bytes, createdAt: row.created_at,
      }));
    },

    // The price is saved first; republishing (upsert) and refreshing the labels is idempotent, so a failed
    // provider sync is reported and the same call can simply be repeated.
    async updateProductPrice({ companyId, productId, price, actor, correlationId }) {
      if (productSync) return productSync.updatePrice({ companyId, productId, price, actor, correlationId });
      if (typeof price !== 'number' || !Number.isFinite(price) || price < 0 || price > 9999999) {
        throw new ProvisioningError(400, 'INVALID_PRICE', 'Price must be a number between 0 and 9,999,999.');
      }
      const product = await prisma.products.findFirst({ where: { id: productId, company_id: companyId } });
      if (!product) throw new ProvisioningError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      const mappings = await prisma.eslStoreMappings.findMany({
        where: { company_id: companyId, ...(product.store_id ? { store_id: product.store_id } : {}), status: 'active' },
      });
      const previous = product.price === null ? null : Number(product.price);
      await prisma.products.update({ where: { id: product.id }, data: { price, updated_at: new Date() } });
      const result = { productId: product.id, previousPrice: previous, price, providerSync: 'synced', refreshedLabels: 0, errorCode: null, targets: [] };
      for (const mapping of mappings) {
        const target = { connectionId: mapping.connection_id, storeId: mapping.store_id, externalStoreId: mapping.external_id, status: 'synced', refreshedLabels: 0, errorCode: null };
        let connection;
        try {
        connection = await loadConnection(companyId, mapping.connection_id);
        const adapter = adapterFor(connection.EslProviders.adapter_key);
        if (connection.status !== 'active' || !connection.EslProviders.active) {
          throw new ProvisioningError(409, 'PROVIDER_CONNECTION_INACTIVE', 'Connection is not active.');
        }
        if (!effectiveCapabilities(adapter, connection.EslProviders.capabilities, connection.capability_overrides).products) {
          throw new ProvisioningError(409, 'CAPABILITY_NOT_SUPPORTED', 'Product publication is not enabled.');
        }
        const published = { ...fromRow(product), price };
        await adapter.publishProduct({ connection: context(connection), externalStoreId: mapping.external_id, product: published });
        await rememberPublished(connection, adapter, published, mapping.external_id);
        const bindings = (await prisma.productLabelBindings.findMany({ where: { product_id: product.id, company_id: companyId, connection_id: mapping.connection_id, status: 'active' } }))
          .filter((binding) => !binding.metadata?.externalStoreId || binding.metadata.externalStoreId === mapping.external_id);
        const labels = bindings.length
          ? await prisma.labels.findMany({ where: { company_id: companyId, connection_id: mapping.connection_id, store_id: mapping.store_id, id: { in: bindings.map((binding) => binding.label_id) } } })
          : [];
        if (labels.length && typeof adapter.refreshLabels === 'function') {
          try {
            target.refreshedLabels = (await adapter.refreshLabels({
              connection: context(connection), externalStoreId: mapping.external_id,
              labels: labels.map((label) => ({ displayCode: bindings.find((binding) => binding.label_id === label.id)?.metadata?.externalLabelId ?? label.display_code })),
            })).refreshed;
          } catch (error) {
            target.status = 'refresh_failed';
            target.errorCode = error.code ?? 'REFRESH_FAILED';
          }
        }
        } catch (error) {
          target.status = 'failed';
          target.errorCode = error.code ?? 'PROVIDER_SYNC_FAILED';
        }
        result.targets.push(target);
        result.refreshedLabels += target.refreshedLabels;
        if (connection) await audit(connection, { eventType: 'product_price_updated', actor, correlationId, after: { productId: product.id, previous, price, ...target } });
      }
      const failures = result.targets.filter((target) => target.status !== 'synced');
      result.providerSync = !mappings.length ? 'not_configured' : failures.length === mappings.length ? failures[0].status : failures.length ? 'partial' : 'synced';
      result.errorCode = failures[0]?.errorCode ?? null;
      return result;
    },

    // Mirrors the provider's catalogue and installed labels. Labels already bound at the provider are
    // recorded as active bindings so they can be rebound or unbound through V2.
    async importStore({ companyId, connectionId, storeId, maxPages, actor, correlationId }) {
      const connection = await loadConnection(companyId, connectionId);
      const mapping = await prisma.eslStoreMappings.findFirst({
        where: { connection_id: connectionId, company_id: companyId, store_id: storeId, status: 'active' },
      });
      if (!mapping) throw new ProvisioningError(409, 'STORE_MAPPING_MISSING', 'Map the store to the connection before importing.');

      const adapter = adapterFor(connection.EslProviders.adapter_key);
      const request = { connection: context(connection), externalStoreId: mapping.external_id, maxPages };
      const products = await adapter.listProducts(request);
      const labels = await adapter.listLabels(request);
      if (products.length > IMPORT_PRODUCT_CAP) throw new ProvisioningError(413, 'IMPORT_TOO_LARGE', 'Catalogue exceeds the import limit.');
      if (labels.some((label) => Array.isArray(label.productExternalIds) && label.productExternalIds.length > 1)) {
        throw new ProvisioningError(409, 'PROVIDER_MULTIPRODUCT_UNSUPPORTED', 'The store contains multiproduct bindings that cannot yet be imported safely.');
      }

      const productIdByExternal = new Map();
      const stats = { products: { created: 0, updated: 0, skipped: 0 }, labels: { created: 0, existing: 0 }, bindings: 0 };

      for (const item of products) {
        if (!item.title || !Number.isFinite(item.price) || item.price < 0) { stats.products.skipped += 1; continue; }
        const found = await prisma.products.findFirst({
          where: { company_id: companyId, store_id: storeId, OR: [{ gtin: item.externalId }, { sku: item.externalId }] },
        });
        const extended = {
          original_price: item.originalPrice ?? null, promotion_text: item.promotionText ?? null, unit_name: item.unitName ?? null,
          attr_category: item.attrCategory ?? null, attr_name: item.attrName ?? null, cust_features: item.custFeatures ?? {},
        };
        if (found) {
          if (productSync) {
            productIdByExternal.set(item.externalId, found.id);
            stats.products.skipped += 1;
            continue;
          }
          const data = { title: item.title, price: item.price, ...extended, updated_at: new Date() };
          await prisma.products.update({ where: { id: found.id }, data });
          productIdByExternal.set(item.externalId, found.id);
          stats.products.updated += 1;
          await rememberPublished(connection, adapter, fromRow({ ...found, ...data }), mapping.external_id, item.externalId);
        } else {
          const id = randomUUID();
          const data = { id, company_id: companyId, store_id: storeId, sku: item.sku || item.externalId, gtin: item.externalId, title: item.title, price: item.price, ...extended };
          await prisma.products.create({ data });
          productIdByExternal.set(item.externalId, id);
          stats.products.created += 1;
          await rememberPublished(connection, adapter, fromRow(data), mapping.external_id, item.externalId);
        }
      }

      for (const label of labels) {
        const productId = label.productExternalId ? productIdByExternal.get(label.productExternalId) : null;
        let row = await prisma.labels.findFirst({ where: { connection_id: connectionId, display_code: label.displayCode } });
        if (row) {
          stats.labels.existing += 1;
        } else {
          row = await prisma.labels.create({
            data: { id: randomUUID(), company_id: companyId, connection_id: connectionId, store_id: storeId, display_code: label.displayCode, status: productId ? 'bound' : 'available' },
          });
          stats.labels.created += 1;
        }
        if (!productId) continue;
        const active = await prisma.productLabelBindings.findFirst({ where: { label_id: row.id, status: { in: ['pending', 'active'] } } });
        if (active) continue;
        await prisma.productLabelBindings.create({
          data: {
            id: randomUUID(), company_id: companyId, connection_id: connectionId, label_id: row.id, product_id: productId,
            status: 'active', bound_at: new Date(),
            metadata: { imported: true, storeId, externalStoreId: mapping.external_id, externalLabelId: label.displayCode, displayCode: label.displayCode },
          },
        });
        await prisma.labels.update({ where: { id: row.id }, data: { status: 'bound', updated_at: new Date() } });
        stats.bindings += 1;
      }

      await prisma.eslConnections.update({
        where: { id_company_id: { id: connectionId, company_id: companyId } }, data: { last_sync_at: new Date() },
      });
      await audit(connection, { eventType: 'store_imported', actor, correlationId, after: stats });
      if (productSync && productIdByExternal.size) await productSync.enqueue({ companyId, productIds: [...productIdByExternal.values()], storeId, correlationId });
      return stats;
    },

    // Excel/CSV catalogue load (V1 parity). `commit: false` validates and classifies without writing.
    // Valid rows are applied even when others fail; failures are listed per row. With `sync` the products
    // are also published to the provider in batches and their fingerprints recorded for fast binds.
    async importProductsFile({ companyId, connectionId, storeId, buffer, commit, sync, actor, correlationId }) {
      const { connection, mapping } = await loadStoreTarget(companyId, connectionId, storeId);
      if (productSync) return productSync.importProductsFile({ companyId, storeId, buffer, commit, sync, actor, correlationId });
      const parsed = fileGuard(() => parseProductRows(buffer, { maxRows: FILE_IMPORT_MAX_ROWS }));
      const codes = parsed.products.map((item) => item.code);
      const existing = [];
      for (let start = 0; start < codes.length; start += 1000) {
        const chunk = codes.slice(start, start + 1000);
        existing.push(...await prisma.products.findMany({
          where: { company_id: companyId, store_id: storeId, OR: [{ gtin: { in: chunk } }, { sku: { in: chunk } }] },
        }));
      }
      const byCode = new Map();
      for (const row of existing) {
        if (row.sku) byCode.set(row.sku, row);
        if (row.gtin) byCode.set(row.gtin, row);
      }
      const summary = {
        mode: commit ? 'commit' : 'preview', totalRows: parsed.totalRows, valid: parsed.products.length,
        created: 0, updated: 0, unchanged: 0, errors: parsed.errors.length,
        errorDetails: parsed.errors.slice(0, MAX_ERRORS_REPORTED),
        sample: parsed.products.slice(0, 10).map((item) => ({ row: item.row, code: item.code, title: item.title, price: item.price, action: byCode.has(item.code) ? 'update' : 'create' })),
        providerSync: { requested: Boolean(commit && sync), published: 0, failed: 0, errorCodes: [] },
      };
      const toPublish = [];
      const toCreate = [];
      for (const item of parsed.products) {
        const found = byCode.get(item.code);
        const fields = {
          title: item.title, price: item.price, original_price: item.originalPrice, promotion_text: item.promotionText,
          unit_name: item.unitName, attr_category: item.attrCategory, attr_name: item.attrName, cust_features: item.custFeatures,
        };
        if (found) {
          const same = found.title === fields.title && Number(found.price) === fields.price
            && (found.original_price === null ? null : Number(found.original_price)) === fields.original_price
            && (found.promotion_text ?? null) === fields.promotion_text && (found.unit_name ?? null) === fields.unit_name
            && (found.attr_category ?? null) === fields.attr_category && (found.attr_name ?? null) === fields.attr_name
            && JSON.stringify(found.cust_features ?? {}) === JSON.stringify(fields.cust_features);
          if (same) { summary.unchanged += 1; if (commit && sync) toPublish.push(fromRow(found)); continue; }
          summary.updated += 1;
          if (!commit) continue;
          const data = { ...fields, updated_at: new Date() };
          await prisma.products.update({ where: { id: found.id }, data });
          toPublish.push(fromRow({ ...found, ...data }));
        } else {
          summary.created += 1;
          if (!commit) continue;
          const data = { id: randomUUID(), company_id: companyId, store_id: storeId, sku: item.sku, gtin: item.gtin, ...fields };
          toCreate.push(data);
          toPublish.push(fromRow(data));
        }
      }
      if (commit) {
        for (let start = 0; start < toCreate.length; start += 500) {
          await prisma.products.createMany({ data: toCreate.slice(start, start + 500) });
        }
        if (sync && toPublish.length) {
          const adapter = adapterFor(connection.EslProviders.adapter_key);
          try {
            const result = await adapter.publishProducts({ connection: context(connection), externalStoreId: mapping.external_id, products: toPublish });
            const okCodes = new Set(result.published);
            summary.providerSync.published = okCodes.size;
            summary.providerSync.failed = result.failed.reduce((total, batch) => total + batch.externalIds.length, 0);
            summary.providerSync.errorCodes = [...new Set(result.failed.map((batch) => batch.errorCode))];
            for (const product of toPublish) {
              const code = adapter.externalProductId(product);
              if (okCodes.has(code)) await rememberPublished(connection, adapter, product, mapping.external_id, code);
            }
          } catch (error) {
            summary.providerSync.failed = toPublish.length;
            summary.providerSync.errorCodes = [error.code ?? 'PROVIDER_SYNC_FAILED'];
          }
        }
        await audit(connection, {
          eventType: 'products_file_imported', actor, correlationId,
          after: { storeId, created: summary.created, updated: summary.updated, unchanged: summary.unchanged, errors: summary.errors, providerSync: summary.providerSync },
        });
      }
      return summary;
    },

    // Excel/CSV label registration. Labels start as "available"; they must already exist in the provider account.
    async importLabelsFile({ companyId, connectionId, storeId, buffer, commit, actor, correlationId }) {
      const { connection } = await loadStoreTarget(companyId, connectionId, storeId);
      const parsed = fileGuard(() => parseLabelRows(buffer, { maxRows: FILE_IMPORT_MAX_ROWS }));
      const codes = parsed.labels.map((item) => item.displayCode);
      const existing = new Set();
      for (let start = 0; start < codes.length; start += 1000) {
        const rows = await prisma.labels.findMany({
          where: { connection_id: connectionId, display_code: { in: codes.slice(start, start + 1000) } }, select: { display_code: true },
        });
        rows.forEach((row) => existing.add(row.display_code));
      }
      const fresh = parsed.labels.filter((item) => !existing.has(item.displayCode));
      const summary = {
        mode: commit ? 'commit' : 'preview', totalRows: parsed.totalRows, valid: parsed.labels.length,
        created: fresh.length, existing: parsed.labels.length - fresh.length, errors: parsed.errors.length,
        errorDetails: parsed.errors.slice(0, MAX_ERRORS_REPORTED),
        sample: parsed.labels.slice(0, 10).map((item) => ({ row: item.row, code: item.displayCode, action: existing.has(item.displayCode) ? 'existing' : 'create' })),
      };
      if (commit) {
        for (let start = 0; start < fresh.length; start += 500) {
          await prisma.labels.createMany({
            data: fresh.slice(start, start + 500).map((item) => ({
              id: randomUUID(), company_id: companyId, connection_id: connectionId, store_id: storeId, display_code: item.displayCode, status: 'available',
            })),
            skipDuplicates: true,
          });
        }
        await audit(connection, {
          eventType: 'labels_file_imported', actor, correlationId,
          after: { storeId, created: summary.created, existing: summary.existing, errors: summary.errors },
        });
      }
      return summary;
    },
  });
}

module.exports = { ProvisioningError, createProvisioningService };
