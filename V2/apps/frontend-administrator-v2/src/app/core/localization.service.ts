import { Injectable, signal } from '@angular/core';

export type V2Language = 'en' | 'es' | 'fr' | 'pt';

const strings: Record<V2Language, Record<string, string>> = {
  en: {
    users: 'Users', createUser: 'Create user', userDisplayName: 'Display name', userRole: 'Role',
    customerRole: 'Customer', userCompany: 'Company', selectCompany: 'Select a company',
    newPassword: 'New password', confirmPassword: 'Confirm password', currentPassword: 'Current password',
    ownPassword: 'Change my password', resetPassword: 'Reset password', savePassword: 'Save password',
    passwordRules: 'At least 12 characters, at most 72 UTF-8 bytes. Confirmation must match.',
    passwordSessionHelp: 'Changing a password revokes all sessions for that user. Changing your own password signs you out.',
    userManagementHelp: 'Create platform administrators or customers assigned to an active company.',
    userCompanyRequired: 'A customer requires an active company. A display name is required.',
    userCreated: 'User created.', passwordUpdated: 'Password updated. Previous sessions have been revoked.',
    userRequestFailed: 'The user request failed. Try again.', userFormInvalid: 'Check required fields, password length and confirmation.',
    usersLoading: 'Loading users…', userActive: 'Active', userInactive: 'Inactive',
    previousPage: 'Previous', nextPage: 'Next', cancel: 'Cancel',
    language: 'Language', adminPortal: 'PLATFORM ADMINISTRATION', secure: 'SECURE ACCESS / V2',
    welcome: 'Welcome back', loginHelp: 'Sign in to administer providers, connections, and label routing.',
    email: 'Work email', password: 'Password', signIn: 'Sign in', signingIn: 'Signing in…',
    independent: 'V2 credentials are independent from V1.', adminOnly: 'This account does not have administrator access.',
    loginError: 'Sign-in failed. Check your email and password.', platform: 'ESL PLATFORM',
    pitch: 'One control room.\nMany provider connections.', overview: 'Overview', companies: 'Companies',
    providers: 'Provider catalog', connections: 'Connections', routing: 'Label routing', operations: 'Operations',
    workspace: 'WORKSPACE', development: 'V2 / DEVELOPMENT', platformAdmin: 'Platform admin',
    localInstance: 'LOCAL INSTANCE', refresh: 'Refresh status', apiService: 'API SERVICE', database: 'DATABASE',
    demoData: 'DEMO DATA', newIds: 'NEW V2 IDS', products: 'products', labels: 'labels',
    freshIds: 'Sample values use fresh V2 identities; V1 records were not migrated.',
    providerLayer: 'PROVIDER LAYER', installedAdapters: 'Installed adapters', enabled: 'ENABLED',
    companyConnections: 'company connections', routedLabels: 'routed labels',
    routingActive: 'Provider routing is active',
    routingHelp: 'Labels carry their own connection. Admin can control provider availability and safely reroute unbound labels.',
    lastCheck: 'LAST CHECK', signOut: 'Sign out', platformStatus: 'PLATFORM STATUS',
    demoWorkspace: 'Demo workspace', multiProvider: 'multi-provider simulator',
    catalog: 'Catalog', simulator: 'SIM', adapterKey: 'Adapter key', adminCatalogTitle: 'Provider catalog',
    availabilityHelp: 'Availability controls whether company connections can start new operations.',
    simulated: 'SIMULATED', catalogEntry: 'CATALOG', disabled: 'Disabled',
    disableHelp: 'Disabling a provider blocks new bindings but preserves its company connections and existing bindings.',
    connectionTitle: 'Connections', connectionHelp: 'Each connection carries its own provider identity and store mapping.',
    labelRoutingTitle: 'Label routing', labelRoutingHelp: 'Each label is assigned to one provider connection. Active bindings prevent reassignment.',
    labelProduct: 'LABEL / PRODUCT', provider: 'PROVIDER', route: 'ROUTE', noRecords: 'No records yet',
    companyContext: 'DEMO COMPANY', noProviders: 'No providers registered.', lastCheckLabel: 'LAST CHECK'
  },
  es: {
    users: 'Usuarios', createUser: 'Crear usuario', userDisplayName: 'Nombre', userRole: 'Rol',
    customerRole: 'Cliente', userCompany: 'Empresa', selectCompany: 'Selecciona una empresa',
    newPassword: 'Nueva contraseña', confirmPassword: 'Confirmar contraseña', currentPassword: 'Contraseña actual',
    ownPassword: 'Cambiar mi contraseña', resetPassword: 'Restablecer contraseña', savePassword: 'Guardar contraseña',
    passwordRules: 'Mínimo 12 caracteres, máximo 72 bytes UTF-8. La confirmación debe coincidir.',
    passwordSessionHelp: 'El cambio invalida todas las sesiones del usuario. Si cambias tu propia contraseña, se cerrará tu sesión.',
    userManagementHelp: 'Crea administradores de plataforma o clientes asignados a una empresa activa.',
    userCompanyRequired: 'El cliente requiere una empresa activa. El nombre es obligatorio.',
    userCreated: 'Usuario creado.', passwordUpdated: 'Contraseña actualizada. Las sesiones anteriores se invalidaron.',
    userRequestFailed: 'La solicitud falló. Intenta nuevamente.', userFormInvalid: 'Revisa los campos obligatorios, la longitud y la confirmación.',
    usersLoading: 'Cargando usuarios…', userActive: 'Activo', userInactive: 'Inactivo',
    previousPage: 'Anterior', nextPage: 'Siguiente', cancel: 'Cancelar',
    language: 'Idioma', adminPortal: 'ADMINISTRACIÓN DE PLATAFORMA', secure: 'ACCESO SEGURO / V2',
    welcome: 'Bienvenido de nuevo', loginHelp: 'Administra proveedores, conexiones y rutas de etiquetas.',
    email: 'Correo de trabajo', password: 'Contraseña', signIn: 'Iniciar sesión', signingIn: 'Ingresando…',
    independent: 'Las credenciales V2 son independientes de V1.', adminOnly: 'Esta cuenta no tiene acceso de administrador.',
    loginError: 'No se pudo iniciar sesión. Revisa el correo y la contraseña.', platform: 'PLATAFORMA ESL',
    pitch: 'Una consola.<br>Muchas conexiones de proveedores.', overview: 'Resumen', companies: 'Empresas',
    providers: 'Catálogo de proveedores', connections: 'Conexiones', routing: 'Rutas de etiquetas', operations: 'Operaciones',
    workspace: 'ESPACIO DE TRABAJO', development: 'V2 / DESARROLLO', platformAdmin: 'Admin de plataforma',
    localInstance: 'INSTANCIA LOCAL', refresh: 'Actualizar estado', apiService: 'SERVICIO API', database: 'BASE DE DATOS',
    demoData: 'DATOS DEMO', newIds: 'IDS NUEVOS V2', products: 'productos', labels: 'etiquetas',
    freshIds: 'Valores de muestra con identidades V2 nuevas; no se migraron registros V1.',
    providerLayer: 'CAPA DE PROVEEDORES', installedAdapters: 'Adaptadores instalados', enabled: 'ACTIVOS',
    companyConnections: 'conexiones de empresa', routedLabels: 'etiquetas enrutadas',
    routingActive: 'El enrutamiento está activo',
    routingHelp: 'Cada etiqueta conserva su conexión. Admin puede habilitar proveedores y cambiar rutas sin binding.',
    lastCheck: 'ÚLTIMA REVISIÓN', signOut: 'Cerrar sesión', platformStatus: 'ESTADO DE PLATAFORMA',
    demoWorkspace: 'Espacio demo', multiProvider: 'simulador multiproveedor',
    catalog: 'Catálogo', simulator: 'SIM', adapterKey: 'Clave del adaptador', adminCatalogTitle: 'Catálogo de proveedores',
    availabilityHelp: 'La disponibilidad controla si las conexiones de empresa pueden iniciar operaciones.',
    simulated: 'SIMULADO', catalogEntry: 'CATÁLOGO', disabled: 'Desactivado',
    disableHelp: 'Desactivar bloquea nuevos bindings, pero conserva conexiones y bindings existentes.',
    connectionTitle: 'Conexiones', connectionHelp: 'Cada conexión conserva la identidad y el mapeo de su proveedor.',
    labelRoutingTitle: 'Rutas de etiquetas', labelRoutingHelp: 'Cada etiqueta pertenece a una conexión; no se puede reasignar con un binding activo.',
    labelProduct: 'ETIQUETA / PRODUCTO', provider: 'PROVEEDOR', route: 'RUTA', noRecords: 'Sin registros',
    companyContext: 'EMPRESA DEMO', noProviders: 'No hay proveedores registrados.', lastCheckLabel: 'ÚLTIMA REVISIÓN'
  },
  fr: {
    users: 'Utilisateurs', createUser: 'Créer un utilisateur', userDisplayName: 'Nom', userRole: 'Rôle',
    customerRole: 'Client', userCompany: 'Entreprise', selectCompany: 'Choisir une entreprise',
    newPassword: 'Nouveau mot de passe', confirmPassword: 'Confirmer le mot de passe', currentPassword: 'Mot de passe actuel',
    ownPassword: 'Changer mon mot de passe', resetPassword: 'Réinitialiser le mot de passe', savePassword: 'Enregistrer',
    passwordRules: 'Au moins 12 caractères, au plus 72 octets UTF-8. La confirmation doit correspondre.',
    passwordSessionHelp: 'Le changement révoque toutes les sessions du compte. Pour votre compte, vous serez déconnecté.',
    userManagementHelp: 'Créer des administrateurs ou des clients liés à une entreprise active.',
    userCompanyRequired: 'Le client doit avoir une entreprise active. Le nom est obligatoire.',
    userCreated: 'Utilisateur créé.', passwordUpdated: 'Mot de passe modifié. Les anciennes sessions sont révoquées.',
    userRequestFailed: 'La demande a échoué. Réessayez.', userFormInvalid: 'Vérifiez les champs, la longueur et la confirmation.',
    usersLoading: 'Chargement…', userActive: 'Actif', userInactive: 'Inactif',
    previousPage: 'Précédent', nextPage: 'Suivant', cancel: 'Annuler',
    language: 'Langue', adminPortal: 'ADMINISTRATION DE LA PLATEFORME', secure: 'ACCÈS SÉCURISÉ / V2',
    welcome: 'Bon retour', loginHelp: 'Gérez les fournisseurs, connexions et routages des étiquettes.',
    email: 'E-mail professionnel', password: 'Mot de passe', signIn: 'Se connecter', signingIn: 'Connexion…',
    independent: 'Les identifiants V2 sont indépendants de V1.', adminOnly: 'Ce compte ne dispose pas des droits administrateur.',
    loginError: 'Connexion impossible. Vérifiez votre e-mail et votre mot de passe.', platform: 'PLATEFORME ESL',
    pitch: 'Une console.<br>Plusieurs connexions fournisseurs.', overview: 'Vue d’ensemble', companies: 'Entreprises',
    providers: 'Catalogue fournisseurs', connections: 'Connexions', routing: 'Routage des étiquettes', operations: 'Opérations',
    workspace: 'ESPACE DE TRAVAIL', development: 'V2 / DÉVELOPPEMENT', platformAdmin: 'Admin plateforme',
    localInstance: 'INSTANCE LOCALE', refresh: 'Actualiser', apiService: 'SERVICE API', database: 'BASE DE DONNÉES',
    demoData: 'DONNÉES DÉMO', newIds: 'NOUVEAUX IDS V2', products: 'produits', labels: 'étiquettes',
    freshIds: 'Valeurs d’exemple avec de nouveaux IDs V2 ; aucun enregistrement V1 migré.',
    providerLayer: 'COUCHE FOURNISSEUR', installedAdapters: 'Adaptateurs installés', enabled: 'ACTIFS',
    companyConnections: 'connexions entreprise', routedLabels: 'étiquettes routées',
    routingActive: 'Le routage fournisseur est actif',
    routingHelp: 'Chaque étiquette conserve sa connexion. L’admin peut activer les fournisseurs et réaffecter les étiquettes libres.',
    lastCheck: 'DERNIÈRE VÉRIFICATION', signOut: 'Déconnexion', platformStatus: 'ÉTAT DE LA PLATEFORME',
    demoWorkspace: 'Espace démo', multiProvider: 'simulateur multi-fournisseur',
    catalog: 'Catalogue', simulator: 'SIM', adapterKey: 'Clé adaptateur', adminCatalogTitle: 'Catalogue fournisseurs',
    availabilityHelp: 'La disponibilité contrôle si les connexions peuvent lancer de nouvelles opérations.',
    simulated: 'SIMULÉ', catalogEntry: 'CATALOGUE', disabled: 'Désactivé',
    disableHelp: 'La désactivation bloque les nouveaux bindings, sans supprimer les connexions ni les bindings existants.',
    connectionTitle: 'Connexions', connectionHelp: 'Chaque connexion conserve l’identité du fournisseur et son mappage de magasin.',
    labelRoutingTitle: 'Routage des étiquettes', labelRoutingHelp: 'Chaque étiquette dépend d’une connexion; une liaison active bloque le changement.',
    labelProduct: 'ÉTIQUETTE / PRODUIT', provider: 'FOURNISSEUR', route: 'ROUTE', noRecords: 'Aucun enregistrement',
    companyContext: 'ENTREPRISE DÉMO', noProviders: 'Aucun fournisseur enregistré.', lastCheckLabel: 'DERNIÈRE VÉRIFICATION'
  },
  pt: {
    users: 'Usuários', createUser: 'Criar usuário', userDisplayName: 'Nome', userRole: 'Perfil',
    customerRole: 'Cliente', userCompany: 'Empresa', selectCompany: 'Selecione uma empresa',
    newPassword: 'Nova senha', confirmPassword: 'Confirmar senha', currentPassword: 'Senha atual',
    ownPassword: 'Alterar minha senha', resetPassword: 'Redefinir senha', savePassword: 'Salvar senha',
    passwordRules: 'Mínimo de 12 caracteres, máximo de 72 bytes UTF-8. A confirmação deve corresponder.',
    passwordSessionHelp: 'A alteração revoga todas as sessões do usuário. Alterar sua própria senha encerra sua sessão.',
    userManagementHelp: 'Crie administradores ou clientes associados a uma empresa ativa.',
    userCompanyRequired: 'O cliente precisa de uma empresa ativa. O nome é obrigatório.',
    userCreated: 'Usuário criado.', passwordUpdated: 'Senha atualizada. Sessões anteriores foram revogadas.',
    userRequestFailed: 'A solicitação falhou. Tente novamente.', userFormInvalid: 'Verifique os campos, o tamanho e a confirmação.',
    usersLoading: 'Carregando…', userActive: 'Ativo', userInactive: 'Inativo',
    previousPage: 'Anterior', nextPage: 'Próximo', cancel: 'Cancelar',
    language: 'Idioma', adminPortal: 'ADMINISTRAÇÃO DA PLATAFORMA', secure: 'ACESSO SEGURO / V2',
    welcome: 'Bem-vindo novamente', loginHelp: 'Administre provedores, conexões e rotas de etiquetas.',
    email: 'E-mail profissional', password: 'Senha', signIn: 'Entrar', signingIn: 'Entrando…',
    independent: 'As credenciais V2 são independentes da V1.', adminOnly: 'Esta conta não possui acesso de administrador.',
    loginError: 'Não foi possível entrar. Verifique o e-mail e a senha.', platform: 'PLATAFORMA ESL',
    pitch: 'Uma central.<br>Muitas conexões de provedores.', overview: 'Visão geral', companies: 'Empresas',
    providers: 'Catálogo de provedores', connections: 'Conexões', routing: 'Rotas de etiquetas', operations: 'Operações',
    workspace: 'ESPAÇO DE TRABALHO', development: 'V2 / DESENVOLVIMENTO', platformAdmin: 'Admin da plataforma',
    localInstance: 'INSTÂNCIA LOCAL', refresh: 'Atualizar status', apiService: 'SERVIÇO API', database: 'BANCO DE DADOS',
    demoData: 'DADOS DEMO', newIds: 'NOVOS IDS V2', products: 'produtos', labels: 'etiquetas',
    freshIds: 'Valores de amostra com novas identidades V2; nenhum registro V1 foi migrado.',
    providerLayer: 'CAMADA DE PROVEDORES', installedAdapters: 'Adaptadores instalados', enabled: 'ATIVOS',
    companyConnections: 'conexões da empresa', routedLabels: 'etiquetas roteadas',
    routingActive: 'O roteamento de provedores está ativo',
    routingHelp: 'Cada etiqueta mantém sua conexão. O admin controla provedores e pode mudar rotas sem vínculo ativo.',
    lastCheck: 'ÚLTIMA VERIFICAÇÃO', signOut: 'Sair', platformStatus: 'STATUS DA PLATAFORMA',
    demoWorkspace: 'Área demo', multiProvider: 'simulador multiprovedor',
    catalog: 'Catálogo', simulator: 'SIM', adapterKey: 'Chave do adaptador', adminCatalogTitle: 'Catálogo de provedores',
    availabilityHelp: 'A disponibilidade controla se conexões podem iniciar novas operações.',
    simulated: 'SIMULADO', catalogEntry: 'CATÁLOGO', disabled: 'Desativado',
    disableHelp: 'Desativar bloqueia novos vínculos, mas preserva conexões e vínculos existentes.',
    connectionTitle: 'Conexões', connectionHelp: 'Cada conexão possui identidade e mapeamento próprios do provedor.',
    labelRoutingTitle: 'Rotas de etiquetas', labelRoutingHelp: 'Cada etiqueta pertence a uma conexão; vínculos ativos impedem a troca.',
    labelProduct: 'ETIQUETA / PRODUTO', provider: 'PROVEDOR', route: 'ROTA', noRecords: 'Sem registros',
    companyContext: 'EMPRESA DEMO', noProviders: 'Nenhum provedor cadastrado.', lastCheckLabel: 'ÚLTIMA VERIFICAÇÃO'
  }
};

@Injectable({ providedIn: 'root' })
export class LocalizationService {
  private readonly languageSignal = signal<V2Language>(this.restoreLanguage());
  readonly currentLanguage = this.languageSignal.asReadonly();
  readonly availableLanguages = [
    { code: 'en' as const, label: 'English' },
    { code: 'es' as const, label: 'Español' },
    { code: 'fr' as const, label: 'Français' },
    { code: 'pt' as const, label: 'Português' }
  ];

  constructor() {
    this.updateDocumentLanguage(this.languageSignal());
  }

  t(key: string): string {
    return strings[this.languageSignal()][key] ?? strings.en[key] ?? key;
  }

  setLanguage(value: string): void {
    if (!['en', 'es', 'fr', 'pt'].includes(value)) return;
    const language = value as V2Language;
    this.languageSignal.set(language);
    try { localStorage.setItem('fast-price-v2.language', language); } catch { /* storage may be disabled */ }
    this.updateDocumentLanguage(language);
  }

  private restoreLanguage(): V2Language {
    try {
      const stored = localStorage.getItem('fast-price-v2.language');
      return stored === 'es' || stored === 'fr' || stored === 'pt' ? stored : 'en';
    } catch {
      return 'en';
    }
  }

  private updateDocumentLanguage(language: V2Language): void {
    if (typeof document !== 'undefined') document.documentElement.lang = language;
  }
}