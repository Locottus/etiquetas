const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { randomUUID } = require('crypto');

function resolveDatabaseConfig() {
  const connectionString = process.env.DATABASE_URL || null;

  if (connectionString) {
    return {
      connectionString,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
    };
  }

  const requiredEnv = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
  const missing = requiredEnv.filter((name) => !process.env[name]);

  if (missing.length > 0) {
    throw new Error(`Missing required database env vars: ${missing.join(', ')}`);
  }

  const pemPath = process.env.DB_SSL_CA_PATH || path.resolve(__dirname, '../../global-bundle.pem');
  const sslConfig = (() => {
    if (process.env.DB_SSL === 'false') {
      return false;
    }

    const ssl = { rejectUnauthorized: false };
    if (fs.existsSync(pemPath)) {
      ssl.ca = fs.readFileSync(pemPath, 'utf8');
    }

    return ssl;
  })();

  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: sslConfig
  };
}

let pool = null;

function getPool() {
  if (!pool) {
    const config = resolveDatabaseConfig();
    pool = new Pool({
      ...(config.connectionString ? { connectionString: config.connectionString } : {
        host: config.host,
        port: config.port,
        database: config.database,
        user: config.user,
        password: config.password
      }),
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      ssl: config.ssl
    });
  }

  return pool;
}

async function query(text, params) {
  return getPool().query(text, params);
}

async function healthcheck() {
  await query('SELECT 1');
}

async function initializeDatabase() {
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS etiqueta (
        id UUID PRIMARY KEY,
        empresa_id UUID REFERENCES empresa(id) ON DELETE CASCADE,
        codigo VARCHAR(100) NOT NULL,
        codigo_zkong VARCHAR(100),
        nombre VARCHAR(200),
        descripcion TEXT,
        estado VARCHAR(50) NOT NULL DEFAULT 'pendiente',
        item_barcode VARCHAR(100),
        store_id VARCHAR(100),
        metadata JSONB DEFAULT '{}'::jsonb,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_sincronizacion TIMESTAMPTZ
      )
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS tienda (
        id UUID PRIMARY KEY,
        empresa_id UUID REFERENCES empresa(id) ON DELETE CASCADE,
        nombre VARCHAR(200) NOT NULL,
        codigo VARCHAR(100),
        direccion TEXT,
        activo BOOLEAN NOT NULL DEFAULT TRUE,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS tienda_id UUID
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS sync_status VARCHAR(50)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS product_code VARCHAR(120)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS product_sku VARCHAR(120)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS item_title VARCHAR(255)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS promotion_text TEXT
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS bar_code VARCHAR(120)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS original_price VARCHAR(60)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS price VARCHAR(60)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS unit_name INTEGER
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS attr_category VARCHAR(120)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS attr_name VARCHAR(120)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS cust_feature1 VARCHAR(255)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS cust_feature2 VARCHAR(255)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS cust_feature3 VARCHAR(255)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS cust_feature4 VARCHAR(255)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS cust_feature5 VARCHAR(255)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS cust_feature6 VARCHAR(255)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS cust_feature7 VARCHAR(255)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS cust_feature8 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature9 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature10 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature11 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature12 VARCHAR(255)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS zkong_store_id VARCHAR(120)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS price_tag_bar_code VARCHAR(120)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS zkong_template_id BIGINT,
      ADD COLUMN IF NOT EXISTS zkong_template_name VARCHAR(255)
    `);

    await query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_name = 'etiqueta' AND column_name = 'codigo'
        ) THEN
          UPDATE etiqueta
          SET
            sync_status = COALESCE(sync_status, estado, 'pendiente'),
            product_code = COALESCE(product_code, codigo_zkong, codigo),
            product_sku = COALESCE(product_sku, item_barcode, metadata->>'productSku'),
            item_title = COALESCE(item_title, nombre, metadata->>'itemTitle'),
            promotion_text = COALESCE(promotion_text, descripcion, metadata->>'promotionText'),
            bar_code = COALESCE(bar_code, metadata->>'barCode', item_barcode),
            original_price = COALESCE(original_price, price, metadata->>'precio'),
            price = COALESCE(price, original_price, metadata->>'precio'),
            unit_name = COALESCE(
              unit_name,
              CASE
                WHEN COALESCE(metadata->>'unitName', '') ~ '^\\d+$' THEN (metadata->>'unitName')::INTEGER
                ELSE NULL
              END
            ),
            attr_category = COALESCE(attr_category, metadata->>'attrCategory'),
            attr_name = COALESCE(attr_name, metadata->>'attrName'),
            cust_feature1 = COALESCE(cust_feature1, metadata->>'custFeature1'),
            cust_feature2 = COALESCE(cust_feature2, metadata->>'custFeature2'),
            cust_feature3 = COALESCE(cust_feature3, metadata->>'custFeature3'),
            cust_feature4 = COALESCE(cust_feature4, metadata->>'custFeature4'),
            cust_feature5 = COALESCE(cust_feature5, metadata->>'custFeature5'),
            cust_feature6 = COALESCE(cust_feature6, metadata->>'custFeature6'),
            cust_feature7 = COALESCE(cust_feature7, metadata->>'custFeature7'),
            cust_feature8 = COALESCE(cust_feature8, metadata->>'custFeature8'),
            cust_feature9 = COALESCE(cust_feature9, metadata->>'custFeature9'),
            cust_feature10 = COALESCE(cust_feature10, metadata->>'custFeature10'),
            cust_feature11 = COALESCE(cust_feature11, metadata->>'custFeature11'),
            cust_feature12 = COALESCE(cust_feature12, metadata->>'custFeature12'),
            zkong_store_id = COALESCE(zkong_store_id, metadata->>'zkongStoreId'),
            price_tag_bar_code = COALESCE(price_tag_bar_code, metadata->>'priceTagBarCode')
          WHERE
            sync_status IS NULL OR
            product_code IS NULL OR
            product_sku IS NULL OR
            item_title IS NULL OR
            promotion_text IS NULL OR
            bar_code IS NULL OR
            original_price IS NULL OR
            price IS NULL OR
            unit_name IS NULL OR
            attr_category IS NULL OR
            attr_name IS NULL OR
            cust_feature1 IS NULL OR
            cust_feature2 IS NULL OR
            cust_feature3 IS NULL OR
            cust_feature4 IS NULL OR
            cust_feature5 IS NULL OR
            cust_feature6 IS NULL OR
            cust_feature7 IS NULL OR
            cust_feature8 IS NULL OR
            cust_feature9 IS NULL OR
            cust_feature10 IS NULL OR
            cust_feature11 IS NULL OR
            cust_feature12 IS NULL OR
            zkong_store_id IS NULL OR
            price_tag_bar_code IS NULL;
        END IF;
      END $$;
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS zkong_access_point (
        id UUID PRIMARY KEY,
        empresa_id UUID NOT NULL REFERENCES empresa(id) ON DELETE CASCADE,
        tienda_id UUID NOT NULL REFERENCES tienda(id) ON DELETE CASCADE,
        zkong_store_id BIGINT,
        ap_id BIGINT,
        ap_mac VARCHAR(60) NOT NULL,
        ap_name VARCHAR(120),
        model VARCHAR(120),
        sn VARCHAR(120),
        online INTEGER,
        operstate INTEGER,
        comment TEXT,
        last_seen_at TIMESTAMPTZ,
        activo BOOLEAN NOT NULL DEFAULT TRUE,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_zkong_access_point_tienda_mac
      ON zkong_access_point(tienda_id, ap_mac)
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_zkong_access_point_empresa_tienda
      ON zkong_access_point(empresa_id, tienda_id)
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS etiqueta_access_point (
        id UUID PRIMARY KEY,
        etiqueta_id UUID NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
        access_point_id UUID NOT NULL REFERENCES zkong_access_point(id) ON DELETE RESTRICT,
        sync_status VARCHAR(50) NOT NULL DEFAULT 'pendiente',
        last_provider_code INTEGER,
        last_provider_message TEXT,
        last_provider_payload JSONB,
        fecha_sincronizacion TIMESTAMPTZ,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_etiqueta_access_point_label
      ON etiqueta_access_point(etiqueta_id)
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_etiqueta_access_point_ap
      ON etiqueta_access_point(access_point_id)
    `);

    await query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'fk_etiqueta_tienda'
        ) THEN
          ALTER TABLE etiqueta
            ADD CONSTRAINT fk_etiqueta_tienda
            FOREIGN KEY (tienda_id) REFERENCES tienda(id)
            ON UPDATE CASCADE
            ON DELETE SET NULL;
        END IF;
      END $$;
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS departamento (
        id UUID PRIMARY KEY,
        empresa_id UUID REFERENCES empresa(id) ON DELETE CASCADE,
        nombre VARCHAR(200) NOT NULL,
        codigo VARCHAR(100),
        activo BOOLEAN NOT NULL DEFAULT TRUE,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS provider_setting (
        id UUID PRIMARY KEY,
        nombre VARCHAR(100) NOT NULL UNIQUE,
        valor TEXT,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS campo_visibilidad_personalizada (
        id UUID PRIMARY KEY,
        empresa_id UUID NOT NULL REFERENCES empresa(id) ON DELETE CASCADE,
        componente VARCHAR(40) NOT NULL,
        campo VARCHAR(120) NOT NULL,
        visible BOOLEAN NOT NULL DEFAULT TRUE,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_campo_visibilidad_personalizada_empresa_componente_campo
      ON campo_visibilidad_personalizada(empresa_id, componente, campo)
    `);

    await query(`
      ALTER TABLE empresa
      ADD COLUMN IF NOT EXISTS zkong_store_id BIGINT,
      ADD COLUMN IF NOT EXISTS external_store_id VARCHAR(120),
      ADD COLUMN IF NOT EXISTS agency_id BIGINT,
      ADD COLUMN IF NOT EXISTS merchant_id BIGINT,
      ADD COLUMN IF NOT EXISTS merchant_name VARCHAR(255),
      ADD COLUMN IF NOT EXISTS contacts VARCHAR(120),
      ADD COLUMN IF NOT EXISTS mailbox VARCHAR(180),
      ADD COLUMN IF NOT EXISTS comment VARCHAR(500),
      ADD COLUMN IF NOT EXISTS zkong_status INTEGER,
      ADD COLUMN IF NOT EXISTS zkong_data_combination INTEGER,
      ADD COLUMN IF NOT EXISTS zkong_source VARCHAR(40) DEFAULT 'zkong',
      ADD COLUMN IF NOT EXISTS fecha_sincronizacion TIMESTAMPTZ
    `);

    await query(`
      ALTER TABLE tienda
      ADD COLUMN IF NOT EXISTS zkong_store_id BIGINT,
      ADD COLUMN IF NOT EXISTS external_store_id VARCHAR(120),
      ADD COLUMN IF NOT EXISTS contacts VARCHAR(120),
      ADD COLUMN IF NOT EXISTS phone VARCHAR(80),
      ADD COLUMN IF NOT EXISTS mailbox VARCHAR(180),
      ADD COLUMN IF NOT EXISTS comment VARCHAR(500),
      ADD COLUMN IF NOT EXISTS zkong_status INTEGER,
      ADD COLUMN IF NOT EXISTS fecha_sincronizacion TIMESTAMPTZ
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS articulo (
        id UUID PRIMARY KEY,
        empresa_id UUID REFERENCES empresa(id) ON DELETE CASCADE,
        product_code VARCHAR(120) NOT NULL,
        product_sku VARCHAR(120),
        item_title VARCHAR(255),
        promotion_text TEXT,
        bar_code VARCHAR(120),
        original_price VARCHAR(60),
        price VARCHAR(60),
        unit_name INTEGER,
        attr_category VARCHAR(120),
        attr_name VARCHAR(120),
        cust_feature1 VARCHAR(255),
        cust_feature2 VARCHAR(255),
        cust_feature3 VARCHAR(255),
        cust_feature4 VARCHAR(255),
        cust_feature5 VARCHAR(255),
        cust_feature6 VARCHAR(255),
        cust_feature7 VARCHAR(255),
        cust_feature8 VARCHAR(255),
        cust_feature9 VARCHAR(255),
        cust_feature10 VARCHAR(255),
        cust_feature11 VARCHAR(255),
        cust_feature12 VARCHAR(255),
        sync_status VARCHAR(50) NOT NULL DEFAULT 'pendiente',
        zkong_store_id VARCHAR(120),
        price_tag_bar_code VARCHAR(120),
        source VARCHAR(40) NOT NULL DEFAULT 'local',
        fecha_sincronizacion TIMESTAMPTZ,
        activo BOOLEAN NOT NULL DEFAULT TRUE,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      ALTER TABLE articulo
      ADD COLUMN IF NOT EXISTS cust_feature3 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature4 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature5 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature6 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature7 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature8 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature9 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature10 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature11 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS cust_feature12 VARCHAR(255),
      ADD COLUMN IF NOT EXISTS sync_status VARCHAR(50) NOT NULL DEFAULT 'pendiente',
      ADD COLUMN IF NOT EXISTS zkong_store_id VARCHAR(120),
      ADD COLUMN IF NOT EXISTS price_tag_bar_code VARCHAR(120),
      ADD COLUMN IF NOT EXISTS zkong_template_id BIGINT,
      ADD COLUMN IF NOT EXISTS zkong_template_name VARCHAR(255),
      ADD COLUMN IF NOT EXISTS source VARCHAR(40) NOT NULL DEFAULT 'local',
      ADD COLUMN IF NOT EXISTS fecha_sincronizacion TIMESTAMPTZ
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS zkong_template (
        id UUID PRIMARY KEY,
        empresa_id UUID NOT NULL REFERENCES empresa(id) ON DELETE CASCADE,
        tienda_id UUID NOT NULL REFERENCES tienda(id) ON DELETE CASCADE,
        zkong_store_id BIGINT NOT NULL,
        template_id BIGINT NOT NULL,
        template_name VARCHAR(255),
        scene_number INTEGER,
        hardware_type INTEGER,
        template_size VARCHAR(40),
        resolution VARCHAR(80),
        attr_category VARCHAR(120),
        attr_name VARCHAR(120),
        item_num INTEGER,
        is_enable INTEGER,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        activo BOOLEAN NOT NULL DEFAULT TRUE,
        fecha_sincronizacion TIMESTAMPTZ,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_zkong_template_tienda_template
      ON zkong_template(tienda_id, template_id)
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_zkong_template_empresa_tienda
      ON zkong_template(empresa_id, tienda_id)
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS etiqueta_template_binding (
        id UUID PRIMARY KEY,
        etiqueta_id UUID NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
        empresa_id UUID REFERENCES empresa(id) ON DELETE SET NULL,
        tienda_id UUID REFERENCES tienda(id) ON DELETE SET NULL,
        zkong_store_id BIGINT,
        template_id BIGINT,
        template_name VARCHAR(255),
        scene_number INTEGER,
        operation VARCHAR(40) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'success',
        price_tag_code VARCHAR(120),
        item_bar_code VARCHAR(120),
        product_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
        provider_code INTEGER,
        provider_message TEXT,
        provider_payload JSONB,
        error_code VARCHAR(80),
        error_message TEXT,
        created_by VARCHAR(120),
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_etiqueta_template_binding_label
      ON etiqueta_template_binding(etiqueta_id, fecha_creacion DESC)
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_etiqueta_template_binding_template
      ON etiqueta_template_binding(template_id, fecha_creacion DESC)
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS articulo_id UUID
    `);

    await query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_etiqueta_articulo'
        ) THEN
          ALTER TABLE etiqueta
            ADD CONSTRAINT fk_etiqueta_articulo
            FOREIGN KEY (articulo_id) REFERENCES articulo(id)
            ON UPDATE CASCADE
            ON DELETE SET NULL;
        END IF;
      END $$;
    `);

    await query(`
      INSERT INTO articulo (
        id,
        empresa_id,
        product_code,
        product_sku,
        item_title,
        promotion_text,
        bar_code,
        original_price,
        price,
        unit_name,
        attr_category,
        attr_name,
        cust_feature1,
        cust_feature2,
        cust_feature3,
        cust_feature4,
        cust_feature5,
        cust_feature6,
        cust_feature7,
        cust_feature8,
        cust_feature9,
        cust_feature10,
        cust_feature11,
        cust_feature12,
        activo,
        fecha_creacion,
        fecha_actualizacion
      )
      SELECT
        gen_random_uuid(),
        l.empresa_id,
        l.product_code,
        l.product_sku,
        l.item_title,
        l.promotion_text,
        l.bar_code,
        l.original_price,
        l.price,
        l.unit_name,
        l.attr_category,
        l.attr_name,
        l.cust_feature1,
        l.cust_feature2,
        l.cust_feature3,
        l.cust_feature4,
        l.cust_feature5,
        l.cust_feature6,
        l.cust_feature7,
        l.cust_feature8,
        l.cust_feature9,
        l.cust_feature10,
        l.cust_feature11,
        l.cust_feature12,
        TRUE,
        NOW(),
        NOW()
      FROM etiqueta l
      LEFT JOIN articulo a
        ON a.empresa_id = l.empresa_id
       AND a.product_code = l.product_code
      WHERE l.product_code IS NOT NULL
        AND a.id IS NULL
    `);

    await query(`
      UPDATE etiqueta l
      SET articulo_id = a.id,
          fecha_actualizacion = NOW()
      FROM articulo a
      WHERE l.articulo_id IS NULL
        AND l.product_code IS NOT NULL
        AND a.empresa_id = l.empresa_id
        AND a.product_code = l.product_code
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_etiqueta_empresa_id ON etiqueta(empresa_id)
    `);

    await query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_empresa_zkong_store_id ON empresa(zkong_store_id)
    `);

    await query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_articulo_empresa_product_code ON articulo(empresa_id, product_code)
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_articulo_empresa_id ON articulo(empresa_id)
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_etiqueta_articulo_id ON etiqueta(articulo_id)
    `);

    await query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_etiqueta_empresa_product_code ON etiqueta(empresa_id, product_code)
    `);

    await query(`
      DROP INDEX IF EXISTS idx_etiqueta_empresa_codigo
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_tienda_empresa_id ON tienda(empresa_id)
    `);

    await query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tienda_id_empresa_id ON tienda(id, empresa_id)
    `);

    await query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tienda_empresa_zkong_store_id ON tienda(empresa_id, zkong_store_id)
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_etiqueta_tienda_id ON etiqueta(tienda_id)
    `);

    await query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'fk_etiqueta_tienda_empresa'
        ) THEN
          ALTER TABLE etiqueta
            ADD CONSTRAINT fk_etiqueta_tienda_empresa
            FOREIGN KEY (tienda_id, empresa_id)
            REFERENCES tienda(id, empresa_id)
            ON UPDATE CASCADE
            ON DELETE RESTRICT;
        END IF;
      END $$;
    `);

    await query(`
      ALTER TABLE etiqueta
      ALTER COLUMN empresa_id SET NOT NULL,
      ALTER COLUMN tienda_id SET NOT NULL
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_departamento_empresa_id ON departamento(empresa_id)
    `);

    await query(`
      ALTER TABLE etiqueta
      DROP COLUMN IF EXISTS codigo,
      DROP COLUMN IF EXISTS codigo_zkong,
      DROP COLUMN IF EXISTS nombre,
      DROP COLUMN IF EXISTS descripcion,
      DROP COLUMN IF EXISTS estado,
      DROP COLUMN IF EXISTS item_barcode,
      DROP COLUMN IF EXISTS store_id,
      DROP COLUMN IF EXISTS metadata
    `);
  } catch (error) {
    if (process.env.AUTH_LOCAL_FALLBACK === 'true') {
      console.warn('Database unavailable for schema bootstrap; continuing in local fallback mode', error.message);
      return;
    }

    throw error;
  }

  if (process.env.AUTH_LOCAL_FALLBACK === 'true') {
    return;
  }

  await query(
    `
      INSERT INTO tipo_usuario (id, descripcion)
      VALUES ($1, 'operador')
      ON CONFLICT (descripcion) DO NOTHING
    `,
    [randomUUID()]
  );

  await query(
    `
      INSERT INTO tipo_usuario (id, descripcion)
      VALUES ($1, 'visualizador')
      ON CONFLICT (descripcion) DO NOTHING
    `,
    [randomUUID()]
  );

  const adminTipoUsuarioResult = await query(
    `
      INSERT INTO tipo_usuario (id, descripcion)
      VALUES ($1, 'administrador')
      ON CONFLICT (descripcion) DO UPDATE
      SET descripcion = EXCLUDED.descripcion
      RETURNING id
    `,
    [randomUUID()]
  );

  const adminTipoUsuarioId = adminTipoUsuarioResult.rows[0].id;
  const shouldSeedAdminUser = process.env.AUTO_SEED_ADMIN_USER === 'true';

  if (!shouldSeedAdminUser) {
    return;
  }

  const email = process.env.SEED_ADMIN_EMAIL || 'admin@esl.local';
  const password = process.env.SEED_ADMIN_PASSWORD || 'admin1234';

  const existingUser = await query('SELECT id FROM usuarios WHERE usuario = $1', [email]);
  if (existingUser.rows.length === 0) {
    const hashedPassword = await bcrypt.hash(password, 10);
    await query(
      `
        INSERT INTO usuarios (
          id,
          usuario,
          clave,
          tipo_usuario,
          activo,
          es_administrador,
          fecha_inicio,
          fecha_expiracion
        )
        VALUES ($1, $2, $3, $4, TRUE, TRUE, NOW(), NULL)
      `,
      [randomUUID(), email, hashedPassword, adminTipoUsuarioId]
    );
  }
}

async function closeDatabase() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = {
  getPool,
  resolveDatabaseConfig,
  query,
  healthcheck,
  initializeDatabase,
  closeDatabase
};