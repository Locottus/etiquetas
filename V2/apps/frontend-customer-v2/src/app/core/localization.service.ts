import { Injectable, signal } from '@angular/core';

export type V2Language = 'en' | 'es' | 'fr' | 'pt';

const strings: Record<V2Language, Record<string, string>> = {
  en: {
    providerCount: 'providers', rejected: 'Rejected', unbindUnavailable: 'Unbinding requires an active connection and enabled unbinding capability.',
    batchLimit: 'Select up to 20 labels per batch.', productAmbiguous: 'This code matches multiple products. Select the product from the list.',
    labelAmbiguous: 'This code exists in multiple connections. Filter by connection or select the exact label from the list.',
    skipContent: 'Skip to content', openNavigation: 'Open navigation', closeNavigation: 'Close navigation',
    search: 'Search', searchHint: 'Name, SKU, GTIN, label or connection', allProviders: 'All providers', allConnections: 'All connections',
    filterStatus: 'Binding status', allStatuses: 'All statuses', unavailable: 'Unavailable', pending: 'Pending',
    clearFilters: 'Clear filters', noMatches: 'No matches. Change your search or filters.', results: 'results', showMore: 'Show more',
    refresh: 'Refresh', loading: 'Loading workspace…', saving: 'Processing operation…', retry: 'Try again',
    clearSelection: 'Clear selection', selectedConnections: 'destination connections', selectProduct: 'Select a product',
    selectionHelp: 'Choose a product and available labels. Review the selection before binding.',
    partialBinding: 'Some labels were not bound. Review the results; unsuccessful labels remain selected.',
    productUnavailable: 'No assigned product', loadingCompany: 'Loading company…', storeUnknown: 'Store not specified',
    labelSelected: 'Label selected', catalogData: 'Catalog data', companyReady: 'Company workspace',
    companyHelp: 'Products and labels are scoped to your company. Each label keeps its own provider connection.',
    connectionInventory: 'Provider connections', availableLabels: 'Available labels', chooseLabels: 'Bind labels',
    connection: 'Connection', failed: 'Failed', succeeded: 'Succeeded',
    language: 'Language', portal: 'CUSTOMER SPACE', workspace: 'YOUR WORKSPACE', companyAccount: 'COMPANY ACCOUNT', providerServer: 'Provider routing stays server-side', secureAccess: 'RETAIL OPERATIONS / V2',
    adminSupport: 'PLATFORM ADMIN SUPPORT', supportCompany: 'Company for support', selectCompany: 'Select a company', selectCompanyPrompt: 'Choose an active company to open its customer workspace.', supportAuditNotice: 'Customer portal access and operations are audited for this company.',
    loginTitle: 'Your store, in sync.', loginHelp: 'Sign in to manage products, electronic labels, and bindings for your company.',
    email: 'Work email', password: 'Password', signIn: 'Sign in to your company', signingIn: 'Signing in…',
    security: 'Your provider connections and credentials stay server-side.', loginError: 'Sign-in failed. Check your email and password.',
    unauthorized: 'This account is not assigned to a customer company.', storeDesk: 'Store desk', overview: 'Overview',
    products: 'Products', labels: 'Labels', bindings: 'Bindings', signOut: 'Sign out',
    homeEyebrow: 'FAST-PRICE RETAIL / V2', homeTitle: 'Store desk',
    homeDescription: 'Electronic shelf labels across your provider connections.', demoActive: 'Demo company active', connectionsActive: 'provider connections',
    photoAlt: 'Supermarket aisle with electronic shelf labels', photoDetailAlt: 'Close view of electronic labels installed below retail products', photoKicker: 'FAST-PRICE / RETAIL SYSTEMS',
    photoTitle: 'One shelf. Multiple label networks.', photoDetail: 'CONNECTED SHELF',
    accountStatus: 'ACCOUNT STATUS', demoCompanyActive: 'Demo company active', demoDescription: 'Demo inventory is split across two independent simulated provider connections.',
    catalog: 'YOUR CATALOG', workspaceData: 'Workspace data', liveDemo: 'LIVE DEMO', reloadCatalog: 'Reload catalog',
    productCount: 'products', labelCount: 'labels', bindingCount: 'Active bindings',
    inDemoCatalog: 'in demo catalog', acrossProviders: 'across 2 providers', currentlyAssigned: 'currently assigned',
    serviceCheck: 'SERVICE CHECK', platformConnection: 'Platform connection', api: 'ESL API', database: 'Database',
    lastCheck: 'Last check', customerPortal: 'FAST-PRICE CUSTOMER PORTAL',
    catalogEyebrow: 'CATALOG', productDescription: 'Canonical products map independently to every provider connection.',
    noProducts: 'No products in this company.', gtin: 'GTIN', currencyUnknown: 'currency not specified',
    inventory: 'INVENTORY', labelDescription: 'Provider identity and connection are read-only routing context.',
    noLabels: 'No labels in this company.', available: 'available', bound: 'bound',
    operations: 'OPERATIONS', bindTitle: 'Bind products',
    bindDescription: 'Selected labels keep their persisted provider destination; mixed batches split server-side.',
    captureProduct: 'Capture product code', captureLabel: 'Capture label code', productCaptured: 'Product code captured', labelCaptured: 'Label code captured',
    manualHint: 'Code (you can also type it manually)', scanProduct: 'Scan product', scanLabel: 'Scan label',
    productFound: 'Product matched', productMissing: 'Product code was not found in this company catalog.',
    labelMissing: 'Label code was not found in this company inventory.', labelUnavailable: 'That label cannot be selected while bound or its provider is disabled.',
    product: 'PRODUCT', destination: 'Destination is resolved from each label.', selected: 'SELECTED',
    bindSelected: 'Bind selected labels', working: 'Working…', latestBatch: 'LATEST BATCH', providerResults: 'Provider results',
    activeLinks: 'ACTIVE LINKS', currentBindings: 'Current bindings', unbind: 'Unbind', unbindScanned: 'Unbind scanned label',
    bindingSuccess: 'labels routed and bound successfully.', unbindSuccess: 'Label unbound successfully.',
    noAvailableLabels: 'No labels are available for binding.', cameraClose: 'Close scanner',
    scannerStarting: 'Starting camera…', scannerHint: 'Align the barcode in the frame.',
    scannerPermission: 'Camera permission was denied. Enter the code manually.',
    scannerUnavailable: 'Camera is unavailable. Enter the code manually.',
    scannerUnsupported: 'Camera scanning is unavailable. Enter the code manually.'
  },
  es: {
    providerCount: 'proveedores', rejected: 'Rechazada', unbindUnavailable: 'Para desvincular se requiere una conexión activa con esa capacidad habilitada.',
    batchLimit: 'Selecciona hasta 20 etiquetas por lote.', productAmbiguous: 'El código coincide con varios productos. Selecciona el producto de la lista.',
    labelAmbiguous: 'El código existe en varias conexiones. Filtra por conexión o selecciona la etiqueta exacta de la lista.',
    skipContent: 'Saltar al contenido', openNavigation: 'Abrir navegación', closeNavigation: 'Cerrar navegación',
    search: 'Buscar', searchHint: 'Nombre, SKU, GTIN, etiqueta o conexión', allProviders: 'Todos los proveedores', allConnections: 'Todas las conexiones',
    filterStatus: 'Estado de vinculación', allStatuses: 'Todos los estados', unavailable: 'No disponible', pending: 'Pendiente',
    clearFilters: 'Limpiar filtros', noMatches: 'Sin coincidencias. Cambia la búsqueda o los filtros.', results: 'resultados', showMore: 'Mostrar más',
    refresh: 'Actualizar', loading: 'Cargando espacio de trabajo…', saving: 'Procesando operación…', retry: 'Reintentar',
    clearSelection: 'Limpiar selección', selectedConnections: 'conexiones de destino', selectProduct: 'Selecciona un producto',
    selectionHelp: 'Elige un producto y etiquetas disponibles. Revisa la selección antes de vincular.',
    partialBinding: 'Algunas etiquetas no se vincularon. Revisa los resultados; las etiquetas sin éxito siguen seleccionadas.',
    productUnavailable: 'Sin producto asignado', loadingCompany: 'Cargando empresa…', storeUnknown: 'Tienda sin especificar',
    labelSelected: 'Etiqueta seleccionada', catalogData: 'Datos del catálogo', companyReady: 'Espacio de la empresa',
    companyHelp: 'Los productos y etiquetas pertenecen a tu empresa. Cada etiqueta conserva su conexión de proveedor.',
    connectionInventory: 'Conexiones de proveedores', availableLabels: 'Etiquetas disponibles', chooseLabels: 'Vincular etiquetas',
    connection: 'Conexión', failed: 'Fallida', succeeded: 'Completada',
    language: 'Idioma', portal: 'ESPACIO DEL CLIENTE', workspace: 'TU ESPACIO', companyAccount: 'EMPRESA', providerServer: 'El enrutamiento de proveedores se controla en el servidor', secureAccess: 'OPERACIONES RETAIL / V2',
    adminSupport: 'SOPORTE ADMINISTRADOR', supportCompany: 'Empresa para soporte', selectCompany: 'Selecciona una empresa', selectCompanyPrompt: 'Elige una empresa activa para abrir su espacio Customer.', supportAuditNotice: 'Los accesos y operaciones Customer quedan auditados para esta empresa.',
    loginTitle: 'Tu tienda, sincronizada.', loginHelp: 'Inicia sesión para gestionar los productos, etiquetas y bindings de tu empresa.',
    email: 'Correo de trabajo', password: 'Contraseña', signIn: 'Entrar a tu empresa', signingIn: 'Ingresando…',
    security: 'Las conexiones y credenciales de proveedores permanecen en el servidor.', loginError: 'No se pudo iniciar sesión. Revisa el correo y la contraseña.',
    unauthorized: 'Esta cuenta no está asignada a una empresa cliente.', storeDesk: 'Panel de tienda', overview: 'Resumen',
    products: 'Productos', labels: 'Etiquetas', bindings: 'Vinculaciones', signOut: 'Cerrar sesión',
    homeEyebrow: 'FAST-PRICE RETAIL / V2', homeTitle: 'Panel de tienda',
    homeDescription: 'Etiquetas electrónicas conectadas a distintos proveedores.', demoActive: 'Empresa demo activa', connectionsActive: 'conexiones de proveedores',
    photoAlt: 'Pasillo de supermercado con etiquetas electrónicas', photoDetailAlt: 'Vista cercana de etiquetas electrónicas instaladas en el estante', photoKicker: 'FAST-PRICE / SISTEMAS RETAIL',
    photoTitle: 'Un estante. Varias redes de etiquetas.', photoDetail: 'ESTANTE CONECTADO',
    accountStatus: 'ESTADO DE CUENTA', demoCompanyActive: 'Empresa demo activa', demoDescription: 'El inventario demo está dividido entre dos conexiones simuladas independientes.',
    catalog: 'CATÁLOGO LOCAL', workspaceData: 'Datos del espacio', liveDemo: 'DEMO ACTIVA', reloadCatalog: 'Recargar catálogo',
    productCount: 'productos', labelCount: 'etiquetas', bindingCount: 'Vinculaciones activas',
    inDemoCatalog: 'en catálogo demo', acrossProviders: 'en 2 proveedores', currentlyAssigned: 'asignados actualmente',
    serviceCheck: 'ESTADO DE SERVICIO', platformConnection: 'Conexión de plataforma', api: 'API ESL', database: 'Base de datos',
    lastCheck: 'Última revisión', customerPortal: 'PORTAL CLIENTE FAST-PRICE',
    catalogEyebrow: 'CATÁLOGO', productDescription: 'Los productos se mapean por separado en cada conexión de proveedor.',
    noProducts: 'No hay productos en esta empresa.', gtin: 'GTIN', currencyUnknown: 'moneda sin especificar',
    inventory: 'INVENTARIO', labelDescription: 'El proveedor y la conexión determinan la ruta y son de solo lectura.',
    noLabels: 'No hay etiquetas en esta empresa.', available: 'disponible', bound: 'vinculada',
    operations: 'OPERACIONES', bindTitle: 'Vincular productos',
    bindDescription: 'Cada etiqueta conserva su proveedor; el servidor divide los lotes entre conexiones.',
    captureProduct: 'Captura el código del producto', captureLabel: 'Captura el código de la etiqueta', productCaptured: 'Código de producto capturado', labelCaptured: 'Código de etiqueta capturado',
    manualHint: 'Código (también puedes escribirlo manualmente)', scanProduct: 'Escanear producto', scanLabel: 'Escanear etiqueta',
    productFound: 'Producto encontrado', productMissing: 'No encontramos ese producto en el catálogo de esta empresa.',
    labelMissing: 'No encontramos esa etiqueta en el inventario de esta empresa.', labelUnavailable: 'La etiqueta está vinculada o su proveedor está desactivado.',
    product: 'PRODUCTO', destination: 'El destino se resuelve desde cada etiqueta.', selected: 'SELECCIONADAS',
    bindSelected: 'Vincular etiquetas', working: 'Procesando…', latestBatch: 'ÚLTIMO LOTE', providerResults: 'Resultados por proveedor',
    activeLinks: 'VÍNCULOS ACTIVOS', currentBindings: 'Bindings actuales', unbind: 'Desvincular', unbindScanned: 'Desvincular etiqueta escaneada',
    bindingSuccess: 'etiquetas enrutadas y vinculadas correctamente.', unbindSuccess: 'Etiqueta desvinculada correctamente.',
    noAvailableLabels: 'No hay etiquetas disponibles para vincular.', cameraClose: 'Cerrar escáner',
    scannerStarting: 'Iniciando cámara…', scannerHint: 'Centra el código de barras en el marco.',
    scannerPermission: 'Se denegó el permiso de cámara. Ingresa el código manualmente.',
    scannerUnavailable: 'La cámara no está disponible. Ingresa el código manualmente.',
    scannerUnsupported: 'Escaneo no disponible. Ingresa el código manualmente.'
  },
  fr: {
    providerCount: 'fournisseurs', rejected: 'Rejetée', unbindUnavailable: 'La déliaison nécessite une connexion active et une capacité de déliaison activée.',
    batchLimit: 'Sélectionnez jusqu’à 20 étiquettes par lot.', productAmbiguous: 'Ce code correspond à plusieurs produits. Choisissez le produit dans la liste.',
    labelAmbiguous: 'Ce code existe dans plusieurs connexions. Filtrez par connexion ou choisissez l’étiquette exacte dans la liste.',
    skipContent: 'Aller au contenu', openNavigation: 'Ouvrir la navigation', closeNavigation: 'Fermer la navigation',
    search: 'Rechercher', searchHint: 'Nom, SKU, GTIN, étiquette ou connexion', allProviders: 'Tous les fournisseurs', allConnections: 'Toutes les connexions',
    filterStatus: 'État de liaison', allStatuses: 'Tous les états', unavailable: 'Indisponible', pending: 'En attente',
    clearFilters: 'Effacer les filtres', noMatches: 'Aucun résultat. Modifiez la recherche ou les filtres.', results: 'résultats', showMore: 'Afficher plus',
    refresh: 'Actualiser', loading: 'Chargement de l’espace…', saving: 'Opération en cours…', retry: 'Réessayer',
    clearSelection: 'Effacer la sélection', selectedConnections: 'connexions de destination', selectProduct: 'Choisir un produit',
    selectionHelp: 'Choisissez un produit et des étiquettes disponibles. Vérifiez la sélection avant de lier.',
    partialBinding: 'Certaines étiquettes ne sont pas liées. Vérifiez les résultats ; elles restent sélectionnées.',
    productUnavailable: 'Aucun produit attribué', loadingCompany: 'Chargement de l’entreprise…', storeUnknown: 'Magasin non précisé',
    labelSelected: 'Étiquette sélectionnée', catalogData: 'Données du catalogue', companyReady: 'Espace entreprise',
    companyHelp: 'Les produits et étiquettes appartiennent à votre entreprise. Chaque étiquette conserve sa connexion.',
    connectionInventory: 'Connexions fournisseurs', availableLabels: 'Étiquettes disponibles', chooseLabels: 'Lier des étiquettes',
    connection: 'Connexion', failed: 'Échec', succeeded: 'Réussite',
    language: 'Langue', portal: 'ESPACE CLIENT', workspace: 'VOTRE ESPACE', companyAccount: 'ENTREPRISE', providerServer: 'Le routage fournisseur reste côté serveur', secureAccess: 'OPÉRATIONS RETAIL / V2',
    adminSupport: 'SUPPORT ADMINISTRATEUR', supportCompany: 'Entreprise à assister', selectCompany: 'Sélectionner une entreprise', selectCompanyPrompt: 'Choisissez une entreprise active pour ouvrir son espace client.', supportAuditNotice: 'Les accès et opérations dans cet espace sont audités pour cette entreprise.',
    loginTitle: 'Votre magasin, synchronisé.', loginHelp: 'Connectez-vous pour gérer les produits, étiquettes et liaisons de votre entreprise.',
    email: 'E-mail professionnel', password: 'Mot de passe', signIn: 'Accéder à l’entreprise', signingIn: 'Connexion…',
    security: 'Les connexions et identifiants fournisseurs restent côté serveur.', loginError: 'Connexion impossible. Vérifiez votre e-mail et votre mot de passe.',
    unauthorized: 'Ce compte n’est affecté à aucune entreprise cliente.', storeDesk: 'Espace magasin', overview: 'Vue d’ensemble',
    products: 'Produits', labels: 'Étiquettes', bindings: 'Liaisons', signOut: 'Déconnexion',
    homeEyebrow: 'FAST-PRICE RETAIL / V2', homeTitle: 'Espace magasin',
    homeDescription: 'Étiquettes électroniques reliées à plusieurs fournisseurs.', demoActive: 'Entreprise démo active', connectionsActive: 'connexions fournisseurs',
    photoAlt: 'Rayon de supermarché avec étiquettes électroniques', photoDetailAlt: 'Vue rapprochée des étiquettes électroniques installées en rayon', photoKicker: 'FAST-PRICE / SYSTÈMES RETAIL',
    photoTitle: 'Un rayon. Plusieurs réseaux d’étiquettes.', photoDetail: 'RAYON CONNECTÉ',
    accountStatus: 'ÉTAT DU COMPTE', demoCompanyActive: 'Entreprise démo active', demoDescription: 'L’inventaire démo est réparti sur deux connexions fournisseurs simulées.',
    catalog: 'CATALOGUE LOCAL', workspaceData: 'Données de l’espace', liveDemo: 'DÉMO ACTIVE', reloadCatalog: 'Recharger le catalogue',
    productCount: 'produits', labelCount: 'étiquettes', bindingCount: 'Liaisons actives',
    inDemoCatalog: 'dans le catalogue démo', acrossProviders: 'sur 2 fournisseurs', currentlyAssigned: 'actuellement liés',
    serviceCheck: 'ÉTAT DU SERVICE', platformConnection: 'Connexion plateforme', api: 'API ESL', database: 'Base de données',
    lastCheck: 'Dernière vérification', customerPortal: 'PORTAIL CLIENT FAST-PRICE',
    catalogEyebrow: 'CATALOGUE', productDescription: 'Les produits sont mappés séparément dans chaque connexion fournisseur.',
    noProducts: 'Aucun produit dans cette entreprise.', gtin: 'GTIN', currencyUnknown: 'devise non spécifiée',
    inventory: 'INVENTAIRE', labelDescription: 'Le fournisseur et la connexion déterminent la route en lecture seule.',
    noLabels: 'Aucune étiquette dans cette entreprise.', available: 'disponible', bound: 'liée',
    operations: 'OPÉRATIONS', bindTitle: 'Lier des produits',
    bindDescription: 'Chaque étiquette garde son fournisseur; le serveur répartit les lots entre connexions.',
    captureProduct: 'Scanner le code produit', captureLabel: 'Scanner le code étiquette', productCaptured: 'Code produit capturé', labelCaptured: 'Code étiquette capturé',
    manualHint: 'Code (saisie manuelle possible)', scanProduct: 'Scanner le produit', scanLabel: 'Scanner l’étiquette',
    productFound: 'Produit trouvé', productMissing: 'Produit introuvable dans le catalogue de cette entreprise.',
    labelMissing: 'Étiquette introuvable dans l’inventaire de cette entreprise.', labelUnavailable: 'Étiquette liée ou fournisseur désactivé.',
    product: 'PRODUIT', destination: 'La destination est résolue depuis chaque étiquette.', selected: 'SÉLECTIONNÉES',
    bindSelected: 'Lier les étiquettes', working: 'Traitement…', latestBatch: 'DERNIER LOT', providerResults: 'Résultats fournisseurs',
    activeLinks: 'LIENS ACTIFS', currentBindings: 'Liaisons actuelles', unbind: 'Délier', unbindScanned: 'Délier l’étiquette scannée',
    bindingSuccess: 'étiquettes routées et liées avec succès.', unbindSuccess: 'Étiquette déliée avec succès.',
    noAvailableLabels: 'Aucune étiquette disponible.', cameraClose: 'Fermer le scanner',
    scannerStarting: 'Démarrage de la caméra…', scannerHint: 'Alignez le code-barres dans le cadre.',
    scannerPermission: 'Autorisation caméra refusée. Saisissez le code manuellement.',
    scannerUnavailable: 'Caméra indisponible. Saisissez le code manuellement.',
    scannerUnsupported: 'Scanner indisponible. Saisissez le code manuellement.'
  },
  pt: {
    providerCount: 'fornecedores', rejected: 'Rejeitada', unbindUnavailable: 'Desvincular exige uma conexão ativa com essa capacidade habilitada.',
    batchLimit: 'Selecione até 20 etiquetas por lote.', productAmbiguous: 'O código corresponde a vários produtos. Selecione o produto na lista.',
    labelAmbiguous: 'O código existe em várias conexões. Filtre por conexão ou selecione a etiqueta exata na lista.',
    skipContent: 'Ir para o conteúdo', openNavigation: 'Abrir navegação', closeNavigation: 'Fechar navegação',
    search: 'Pesquisar', searchHint: 'Nome, SKU, GTIN, etiqueta ou conexão', allProviders: 'Todos os fornecedores', allConnections: 'Todas as conexões',
    filterStatus: 'Estado de vínculo', allStatuses: 'Todos os estados', unavailable: 'Indisponível', pending: 'Pendente',
    clearFilters: 'Limpar filtros', noMatches: 'Sem resultados. Altere a pesquisa ou os filtros.', results: 'resultados', showMore: 'Mostrar mais',
    refresh: 'Atualizar', loading: 'Carregando espaço…', saving: 'Processando operação…', retry: 'Tentar novamente',
    clearSelection: 'Limpar seleção', selectedConnections: 'conexões de destino', selectProduct: 'Selecione um produto',
    selectionHelp: 'Escolha um produto e etiquetas disponíveis. Revise a seleção antes de vincular.',
    partialBinding: 'Algumas etiquetas não foram vinculadas. Revise os resultados; elas continuam selecionadas.',
    productUnavailable: 'Sem produto atribuído', loadingCompany: 'Carregando empresa…', storeUnknown: 'Loja não especificada',
    labelSelected: 'Etiqueta selecionada', catalogData: 'Dados do catálogo', companyReady: 'Espaço da empresa',
    companyHelp: 'Produtos e etiquetas pertencem à sua empresa. Cada etiqueta mantém sua conexão de fornecedor.',
    connectionInventory: 'Conexões de fornecedores', availableLabels: 'Etiquetas disponíveis', chooseLabels: 'Vincular etiquetas',
    connection: 'Conexão', failed: 'Falha', succeeded: 'Concluída',
    language: 'Idioma', portal: 'ESPAÇO DO CLIENTE', workspace: 'SEU ESPAÇO', companyAccount: 'EMPRESA', providerServer: 'O roteamento dos provedores fica no servidor', secureAccess: 'OPERAÇÕES DE VAREJO / V2',
    adminSupport: 'SUPORTE DO ADMINISTRADOR', supportCompany: 'Empresa do atendimento', selectCompany: 'Selecione uma empresa', selectCompanyPrompt: 'Escolha uma empresa ativa para abrir o espaço do cliente.', supportAuditNotice: 'Os acessos e operações neste espaço são auditados para esta empresa.',
    loginTitle: 'Sua loja, sincronizada.', loginHelp: 'Entre para gerenciar produtos, etiquetas e vínculos da sua empresa.',
    email: 'E-mail profissional', password: 'Senha', signIn: 'Entrar na empresa', signingIn: 'Entrando…',
    security: 'Conexões e credenciais dos provedores permanecem no servidor.', loginError: 'Não foi possível entrar. Verifique o e-mail e a senha.',
    unauthorized: 'Esta conta não está vinculada a uma empresa cliente.', storeDesk: 'Área da loja', overview: 'Visão geral',
    products: 'Produtos', labels: 'Etiquetas', bindings: 'Vínculos', signOut: 'Sair',
    homeEyebrow: 'FAST-PRICE RETAIL / V2', homeTitle: 'Área da loja',
    homeDescription: 'Etiquetas eletrônicas conectadas a vários provedores.', demoActive: 'Empresa demo ativa', connectionsActive: 'conexões de provedores',
    photoAlt: 'Corredor de supermercado com etiquetas eletrônicas', photoDetailAlt: 'Detalhe das etiquetas eletrônicas instaladas na prateleira', photoKicker: 'FAST-PRICE / SISTEMAS DE VAREJO',
    photoTitle: 'Uma prateleira. Várias redes de etiquetas.', photoDetail: 'PRATELEIRA CONECTADA',
    accountStatus: 'STATUS DA CONTA', demoCompanyActive: 'Empresa demo ativa', demoDescription: 'O estoque demo está dividido em duas conexões simuladas independentes.',
    catalog: 'CATÁLOGO LOCAL', workspaceData: 'Dados do espaço', liveDemo: 'DEMO ATIVA', reloadCatalog: 'Recarregar catálogo',
    productCount: 'produtos', labelCount: 'etiquetas', bindingCount: 'Vínculos ativos',
    inDemoCatalog: 'no catálogo demo', acrossProviders: 'em 2 provedores', currentlyAssigned: 'atribuídos agora',
    serviceCheck: 'STATUS DO SERVIÇO', platformConnection: 'Conexão da plataforma', api: 'API ESL', database: 'Banco de dados',
    lastCheck: 'Última verificação', customerPortal: 'PORTAL DO CLIENTE FAST-PRICE',
    catalogEyebrow: 'CATÁLOGO', productDescription: 'Produtos são mapeados separadamente em cada conexão de provedor.',
    noProducts: 'Nenhum produto nesta empresa.', gtin: 'GTIN', currencyUnknown: 'moeda não especificada',
    inventory: 'INVENTÁRIO', labelDescription: 'Provedor e conexão determinam o destino e são somente leitura.',
    noLabels: 'Nenhuma etiqueta nesta empresa.', available: 'disponível', bound: 'vinculada',
    operations: 'OPERAÇÕES', bindTitle: 'Vincular produtos',
    bindDescription: 'Cada etiqueta mantém seu provedor; o servidor divide lotes entre conexões.',
    captureProduct: 'Capturar código do produto', captureLabel: 'Capturar código da etiqueta', productCaptured: 'Código do produto capturado', labelCaptured: 'Código da etiqueta capturado',
    manualHint: 'Código (também pode digitar manualmente)', scanProduct: 'Escanear produto', scanLabel: 'Escanear etiqueta',
    productFound: 'Produto localizado', productMissing: 'Produto não encontrado no catálogo desta empresa.',
    labelMissing: 'Etiqueta não encontrada no inventário desta empresa.', labelUnavailable: 'Etiqueta vinculada ou provedor desativado.',
    product: 'PRODUTO', destination: 'O destino é resolvido por cada etiqueta.', selected: 'SELECIONADAS',
    bindSelected: 'Vincular etiquetas', working: 'Processando…', latestBatch: 'ÚLTIMO LOTE', providerResults: 'Resultados por provedor',
    activeLinks: 'VÍNCULOS ATIVOS', currentBindings: 'Vínculos atuais', unbind: 'Desvincular', unbindScanned: 'Desvincular etiqueta escaneada',
    bindingSuccess: 'etiquetas roteadas e vinculadas com sucesso.', unbindSuccess: 'Etiqueta desvinculada com sucesso.',
    noAvailableLabels: 'Nenhuma etiqueta disponível para vínculo.', cameraClose: 'Fechar scanner',
    scannerStarting: 'Iniciando câmera…', scannerHint: 'Alinhe o código de barras na moldura.',
    scannerPermission: 'Permissão da câmera negada. Digite o código manualmente.',
    scannerUnavailable: 'Câmera indisponível. Digite o código manualmente.',
    scannerUnsupported: 'Scanner indisponível. Digite o código manualmente.'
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
    this.setDocumentLanguage(this.languageSignal());
  }

  t(key: string): string {
    return strings[this.languageSignal()][key] ?? strings.en[key] ?? key;
  }

  setLanguage(value: string): void {
    if (!['en', 'es', 'fr', 'pt'].includes(value)) return;
    const language = value as V2Language;
    this.languageSignal.set(language);
    try { localStorage.setItem('fast-price-v2.language', language); } catch { /* storage may be disabled */ }
    this.setDocumentLanguage(language);
  }

  private restoreLanguage(): V2Language {
    try {
      const stored = localStorage.getItem('fast-price-v2.language');
      return stored === 'es' || stored === 'fr' || stored === 'pt' ? stored : 'en';
    } catch {
      return 'en';
    }
  }

  private setDocumentLanguage(language: V2Language): void {
    if (typeof document !== 'undefined') document.documentElement.lang = language;
  }
}