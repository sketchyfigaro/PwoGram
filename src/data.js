export const categories = [
  { id: 'festival', kre: 'Festival ou Fest', fr: 'Festival ou Fest' },
  { id: 'culture', kre: 'Kilti', fr: 'Culture' },
  { id: 'fashion', kre: 'Mòd & Fachonn', fr: 'Mode & Fashion' },
  { id: 'day', kre: 'Evenman lajounen', fr: 'Événement en plein jour' },
  { id: 'night', kre: 'Evenman lanwit', fr: 'Événement en pleine nuit' },
  { id: 'cinema', kre: 'Sine', fr: 'Ciné' },
  { id: 'meetup', kre: 'Rankont', fr: 'Rencontre' },
  { id: 'picnic', kre: 'Piknik', fr: 'Picnic' },
  { id: 'fair', kre: 'Fwa', fr: 'Foire' },
  { id: 'dinner', kre: 'Dine', fr: 'Dîner' },
  { id: 'concert', kre: 'Konsè', fr: 'Concert' },
  { id: 'literature', kre: 'Aktivite literè', fr: 'Activité littéraire' },
  { id: 'karaoke', kre: 'Karawoke', fr: 'Karaoké' },
  { id: 'fun', kre: 'Divètisman', fr: 'Divertissement' },
  { id: 'children', kre: 'Aktivite timoun', fr: 'Activité pour enfants' },
];

const city = (id, fr, kre = fr) => ({ id, fr, kre });

export const departments = [
  { id: 'ouest', fr: 'Ouest', kre: 'Lwès', cities: [city('port-au-prince', 'Port-au-Prince', 'Pòtoprens'), city('delmas', 'Delmas', 'Delma'), city('petion-ville', 'Pétion-Ville', 'Petyonvil'), city('tabarre', 'Tabarre', 'Tabarè'), city('carrefour', 'Carrefour', 'Kafou'), city('cite-soleil', 'Cité Soleil', 'Site Solèy'), city('croix-des-bouquets', 'Croix-des-Bouquets', 'Kwadèboukè'), city('kenscoff', 'Kenscoff', 'Kenskòf'), city('gressier', 'Gressier', 'Gresye'), city('leogane', 'Léogâne', 'Leyogàn'), city('petit-goave', 'Petit-Goâve', 'Ti Goave'), city('grand-goave', 'Grand-Goâve', 'Gran Goave'), city('cabaret', 'Cabaret', 'Kabarè'), city('arcahaie', 'Arcahaie', 'Larkaye'), city('thomazeau', 'Thomazeau'), city('ganthier', 'Ganthier'), city('fonds-verrettes', 'Fonds-Verrettes'), city('anse-a-galets', 'Anse-à-Galets', 'Lagonav')] },
  { id: 'artibonite', fr: 'Artibonite', kre: 'Latibonit', cities: [city('gonaives', 'Gonaïves', 'Gonayiv'), city('saint-marc', 'Saint-Marc', 'Sen Mak'), city('dessalines', 'Dessalines', 'Desalin'), city('verrettes', 'Verrettes', 'Vèrèt'), city('petite-riviere-artibonite', "Petite-Rivière de l’Artibonite"), city('liancourt', 'Liancourt'), city('gros-morne', 'Gros-Morne'), city('ennery', 'Ennery'), city('l-estere', 'L’Estère'), city('marmelade', 'Marmelade'), city('saint-michel', "Saint-Michel de l’Attalaye"), city('desdunes', 'Desdunes'), city('grande-saline', 'Grande-Saline'), city('anse-rouge', 'Anse-Rouge'), city('terre-neuve', 'Terre-Neuve')] },
  { id: 'nord', fr: 'Nord', kre: 'Nò', cities: [city('cap-haitien', 'Cap-Haïtien', 'Okap'), city('limonade', 'Limonade', 'Limonad'), city('quartier-morin', 'Quartier-Morin'), city('plaine-du-nord', 'Plaine-du-Nord'), city('milot', 'Milot', 'Milo'), city('acul-du-nord', 'Acul-du-Nord'), city('limbe', 'Limbé', 'Lenbe'), city('port-margot', 'Port-Margot'), city('grande-riviere-du-nord', 'Grande-Rivière-du-Nord'), city('bahon', 'Bahon'), city('dondon', 'Dondon'), city('plaisance', 'Plaisance'), city('pilate', 'Pilate'), city('borgne', 'Borgne'), city('saint-raphael', 'Saint-Raphaël'), city('pignon', 'Pignon'), city('ranquitte', 'Ranquitte'), city('la-victoire', 'La Victoire'), city('labadee', 'Labadee')] },
  { id: 'nord-est', fr: 'Nord-Est', kre: 'Nòdès', cities: [city('fort-liberte', 'Fort-Liberté', 'Fòlibète'), city('ouanaminthe', 'Ouanaminthe', 'Wanament'), city('trou-du-nord', 'Trou-du-Nord'), city('caracol', 'Caracol'), city('terrier-rouge', 'Terrier-Rouge'), city('vallieres', 'Vallières'), city('mombin-crochu', 'Mombin-Crochu'), city('carice', 'Carice'), city('mont-organise', 'Mont-Organisé'), city('perches', 'Perches'), city('ferrier', 'Ferrier'), city('sainte-suzanne', 'Sainte-Suzanne'), city('capotille', 'Capotille')] },
  { id: 'nord-ouest', fr: 'Nord-Ouest', kre: 'Nòdwès', cities: [city('port-de-paix', 'Port-de-Paix', 'Pòdpè'), city('saint-louis-du-nord', 'Saint-Louis-du-Nord'), city('mole-saint-nicolas', 'Môle-Saint-Nicolas'), city('jean-rabel', 'Jean-Rabel'), city('bassin-bleu', 'Bassin-Bleu'), city('anse-a-foleur', 'Anse-à-Foleur'), city('chansolme', 'Chansolme'), city('la-tortue', 'La Tortue'), city('bombardopolis', 'Bombardopolis'), city('baie-de-henne', 'Baie-de-Henne')] },
  { id: 'centre', fr: 'Centre', kre: 'Sant', cities: [city('hinche', 'Hinche', 'Ench'), city('mirebalais', 'Mirebalais', 'Mibalè'), city('lascahobas', 'Lascahobas'), city('belladere', 'Belladère'), city('saut-deau', 'Saut-d’Eau'), city('thomonde', 'Thomonde'), city('cerca-la-source', 'Cerca-la-Source'), city('maissade', 'Maïssade'), city('thomassique', 'Thomassique'), city('boucan-carre', 'Boucan-Carré'), city('savanette', 'Savanette')] },
  { id: 'sud', fr: 'Sud', kre: 'Sid', cities: [city('les-cayes', 'Les Cayes', 'Okay'), city('aquin', 'Aquin', 'Aken'), city('cavaillon', 'Cavaillon', 'Kavayon'), city('saint-louis-du-sud', 'Saint-Louis-du-Sud'), city('torbeck', 'Torbeck'), city('chantal', 'Chantal'), city('camp-perrin', 'Camp-Perrin'), city('port-salut', 'Port-Salut', 'Pòsali'), city('ile-a-vache', 'Île-à-Vache'), city('roche-a-bateaux', 'Roche-à-Bateaux'), city('les-anglais', 'Les Anglais'), city('chardonnieres', 'Chardonnières'), city('coteaux', 'Côteaux'), city('port-a-piment', 'Port-à-Piment'), city('tiburon', 'Tiburon'), city('arniquet', 'Arniquet'), city('maniche', 'Maniche'), city('saint-jean-du-sud', 'Saint-Jean-du-Sud')] },
  { id: 'sud-est', fr: 'Sud-Est', kre: 'Sidès', cities: [city('jacmel', 'Jacmel', 'Jakmèl'), city('marigot', 'Marigot'), city('cayes-jacmel', 'Cayes-Jacmel'), city('vallee-de-jacmel', 'La Vallée-de-Jacmel'), city('bainet', 'Bainet'), city('cotes-de-fer', 'Côtes-de-Fer'), city('belle-anse', 'Belle-Anse'), city('grand-gosier', 'Grand-Gosier'), city('thiotte', 'Thiotte'), city('anse-a-pitres', 'Anse-à-Pitres')] },
  { id: 'grand-anse', fr: "Grand’Anse", kre: 'Grandans', cities: [city('jeremie', 'Jérémie', 'Jeremi'), city('abricots', 'Abricots'), city('bonbon', 'Bonbon'), city('moron', 'Moron'), city('chambellan', 'Chambellan'), city('dame-marie', 'Dame-Marie'), city('les-irois', 'Les Irois'), city('anse-d-hainault', "Anse-d’Hainault"), city('corail', 'Corail'), city('roseaux', 'Roseaux'), city('beaumont', 'Beaumont'), city('pestel', 'Pestel')] },
  { id: 'nippes', fr: 'Nippes', kre: 'Nip', cities: [city('miragoane', 'Miragoâne', 'Miragwàn'), city('petit-trou-de-nippes', 'Petit-Trou-de-Nippes'), city('anse-a-veau', 'Anse-à-Veau'), city('l-asile', 'L’Asile'), city('baraderes', 'Baradères'), city('grand-boucan', 'Grand-Boucan'), city('arnaud', 'Arnaud'), city('paillant', 'Paillant'), city('fonds-des-negres', 'Fonds-des-Nègres'), city('plaisance-du-sud', 'Plaisance-du-Sud'), city('petite-riviere-nippes', 'Petite-Rivière de Nippes')] },
];

export const events = [];

export function getDepartment(id) { return departments.find((item) => item.id === id); }
export function getCity(departmentId, cityId) { return getDepartment(departmentId)?.cities.find((item) => item.id === cityId); }
export function getCategory(id) { return categories.find((item) => item.id === id); }
