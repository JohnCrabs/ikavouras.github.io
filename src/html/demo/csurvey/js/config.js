// Διευθύνσεις υπηρεσιών και υποβάθρων. Αν αλλάξει κάποια υπηρεσία, διορθώνεται εδώ.
window.CS = window.CS || {};

(function () {
  const TEE = 'https://sdigmap.tee.gov.gr/mapping/rest/services/UDM/';
  const KT = 'https://services-eu1.arcgis.com/40tFGWzosjaLJpmn/arcgis/rest/services/';
  const KTT = 'https://tiles-eu1.arcgis.com/40tFGWzosjaLJpmn/arcgis/rest/services/';
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';

  CS.config = {
    // Υποχρεωτική αναφορά πηγής κατά τους όρους χρήσης του maps.ktimatologio.gr.
    credit: 'Πηγή δεδομένων: Ν.Π.Δ.Δ. ΕΛΛΗΝΙΚΟ ΚΤΗΜΑΤΟΛΟΓΙΟ',
    tee: {
      planning: TEE + 'UDM_SERVICE_POLEODOMIKI_PLIROFORIA/MapServer',
      extra: [
        { title: 'Ρυθμίσεις εξωαστικού χώρου (ΖΟΕ, ΠΔ)', url: TEE + 'UDM_SERVICE_RYTHMISEIS_EXOASTIKOU_CHOROU/MapServer' },
        { title: 'Natura 2000 και δασικοί χάρτες (ΤΕΕ)', url: TEE + 'UDM_SERVICE_NATURA_DASIKA/MapServer' },
        { title: 'Αρχαιολογικά', url: TEE + 'UDM_SERVICE_ARCHAIOLOGIKO/MapServer' }
      ]
    },
    // Σειρά αναζήτησης γεωτεμαχίου: πρώτα το λειτουργούν κτηματολόγιο.
    cadastre: [
      { title: 'Λειτουργούν κτηματολόγιο', url: KT + 'GEOTEMAXIA_LEITOURGOUN_ON_gdb/FeatureServer/0' },
      { title: 'Ανάρτηση κτηματογράφησης', url: KT + 'GEOTEMAXIA_ANARTHSH_ON_gdb/FeatureServer/0' },
      { title: 'Προανάρτηση', url: KT + 'GEOTEMAXIA_PROANARTHSH_ON_gdb/FeatureServer/0' },
      { title: 'Προκαταρκτικά υπόβαθρα', url: KT + 'GEOTEMAXIA_PROKATARKTIKA_ON_gdb/FeatureServer/0' }
    ],
    forest: [
      { key: 'kyr', title: 'Δασικός χάρτης (κυρωμένος)', url: KT + 'DASIKA_KYROSH_P_gdb/FeatureServer/0' },
      { key: 'anart', title: 'Δασικός χάρτης (αναρτημένος)', url: KT + 'DASIKA_ANARTHSH_P_gdb/FeatureServer/0' },
      { key: 'hist', title: 'Ιστορικός δασικός χάρτης 1945-60', url: KT + 'DASIKA_ANARTHSH_45_60_gdb/FeatureServer/0' }
    ],
    // Σημασίες κατά τον πίνακα συμβόλων του ΥΠΕΝ. Τα χρώματα είναι της εφαρμογής, όχι επίσημα.
    forestCodes: {
      'ΔΔ': ['#1b7f2a', 'δασική παλαιά και σήμερα'],
      'ΔΑ': ['#f2c200', 'δασική παλαιά, άλλη σήμερα'],
      'ΑΔ': ['#7ccf4f', 'άλλη παλαιά, δασική σήμερα'],
      'ΑΑ': ['#f4a6b8', 'άλλη παλαιά και σήμερα'],
      'ΠΔ': ['#0b4d3a', 'πράξη χαρακτηρισμού: δασική'],
      'ΠΑ': ['#c97b63', 'πράξη χαρακτηρισμού: μη δασική'],
      'ΠΧ': ['#b59b2d', 'πράξη χαρακτηρισμού: χορτολιβ.'],
      'ΧΧ': ['#d9a441', 'χορτολιβαδική παλαιά και σήμερα'],
      'ΧΑ': ['#e8cfa0', 'χορτολιβ. παλαιά, άλλη σήμερα'],
      'ΑΧ': ['#c9d36a', 'άλλη παλαιά, χορτολιβ. σήμερα'],
      'Δ': ['#1b7f2a', 'δασική (παλαιά λήψη)'],
      'Α': ['#f4a6b8', 'άλλης μορφής (παλαιά λήψη)'],
      'Χ': ['#d9a441', 'χορτολιβαδική (παλαιά λήψη)'],
      'ΑΝ': ['#d40000', 'αναδασωτέα ή δασωτέα']
    },

    // cors:false = εμφανίζεται στον χάρτη αλλά δεν μπορεί να μπει σε εξαγόμενη εικόνα.
    basemaps: [
      { id: 'esri-street', name: 'Esri οδικό', type: 'xyz', url: ESRI + 'World_Street_Map/MapServer/tile/{z}/{y}/{x}', maxZoom: 19, attr: '© Esri' },
      { id: 'osm', name: 'OpenStreetMap', type: 'xyz', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxZoom: 19, attr: '© OpenStreetMap', needsHttp: true },
      { id: 'otm', name: 'OpenTopoMap', type: 'xyz', url: 'https://{a-c}.tile.opentopomap.org/{z}/{x}/{y}.png', maxZoom: 17, attr: '© OpenTopoMap, © OpenStreetMap' },
      { id: 'esri-img', name: 'Esri δορυφορικό', type: 'xyz', url: ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}', maxZoom: 19, attr: '© Esri, Maxar, Earthstar Geographics' },
      { id: 'esri-topo', name: 'Esri τοπογραφικό', type: 'xyz', url: ESRI + 'World_Topo_Map/MapServer/tile/{z}/{y}/{x}', maxZoom: 19, attr: '© Esri' },
      { id: 'g-sat', name: 'Google δορυφορικό', type: 'xyz', url: 'https://mt{0-3}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', maxZoom: 20, attr: '© Google' },
      { id: 'g-hyb', name: 'Google υβριδικό', type: 'xyz', url: 'https://mt{0-3}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', maxZoom: 20, attr: '© Google' },
      { id: 'g-road', name: 'Google οδικό', type: 'xyz', url: 'https://mt{0-3}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', maxZoom: 20, attr: '© Google' },
      { id: 'kt-wms', name: 'Ορθοφωτό Κτηματολογίου (WMS, μόνο οθόνη)', type: 'wms', url: 'https://gis.ktimanet.gr/wms/wmsopen/wmsserver.aspx', layer: 'BASEMAP', version: '1.1.1', cors: false, attr: '© Ελληνικό Κτηματολόγιο' },
      { id: 'kt-1516', name: 'Ορθοφωτό Κτηματολογίου 2015-16', type: 'xyz', url: KTT + 'Greece_Basemap_v2/MapServer/tile/{z}/{y}/{x}', maxZoom: 19, attr: '© Ελληνικό Κτηματολόγιο' },
      { id: 'kt-0709', name: 'Ορθοφωτό Κτηματολογίου 2007-09', type: 'xyz', url: KTT + 'LSO_v2/MapServer/tile/{z}/{y}/{x}', maxZoom: 18, attr: '© Ελληνικό Κτηματολόγιο' },
      { id: 'kt-1945', name: 'Αεροφωτογραφίες 1945-60', type: 'xyz', url: KTT + 'OFX_45_v2/MapServer/tile/{z}/{y}/{x}', maxZoom: 17, attr: '© Ελληνικό Κτηματολόγιο' },
      { id: 'none', name: 'Χωρίς υπόβαθρο', type: 'none', attr: '' }
    ],

    routing: { car: 'https://routing.openstreetmap.de/routed-car/route/v1/driving/', foot: 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/' },
    geocoder: 'https://nominatim.openstreetmap.org/search',
    fonts: {
      normal: 'https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans.ttf',
      bold: 'https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans-Bold.ttf'
    }
  };
})();
