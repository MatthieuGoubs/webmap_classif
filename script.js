/* 1. CONFIGURATION DE LA CARTE ET RESTRICTIONS (ÉCO-CONCEPTION) */

// Définition de l'emprise maximale (Max Bounds) pour limiter le chargement hors zone
var studyArea = [
    [48.15, -4.15], // Sud-Ouest
    [48.75, -3.45]  // Nord-Est
];    

// Initialisation de l'objet Map avec gestion du zoom et des limites géographiques
var map = L.map('map', {
    minZoom: 9,
    maxZoom: 18,
    maxBounds: studyArea,
    maxBoundsViscosity: 1.0 // Empêche tout rebond à l'extérieur des limites
}).setView([48.4446859, -3.8011563], 12);

// Correction d'un bug d'affichage potentiel lors du chargement initial de la div
setTimeout(function(){ map.invalidateSize()}, 400);



/* 2. INTERFACE UTILISATEUR (UI) - ÉLÉMENTS FLOTTANTS */

// Création du titre dynamique en haut à droite
var title = L.control({position: 'topright'});
title.onAdd = function (map) {
    var div = L.DomUtil.create('div', 'info-title');
    div.innerHTML = '<h4>Occupation du sol dans le Finistère</h4><p>Résultat de la classification supervisée effectuée dans le projet de l\'UE 901_2</p>';
    return div;
};
title.addTo(map);

// Ajout de l'échelle métrique (indispensable pour l'analyse spatiale)
L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);



/* 3. GESTION DES FONDS DE PLAN (FLUX TUILES) */

// Fond de carte standard OpenStreetMap
var osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);

// Fond de carte satellite (Flux ESRI World Imagery)
var satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community'
});



/* 4. COUCHES WMS (RASTER ET VECTEURS DENSES VIA GEOSERVER) */

// Appel du flux WMS pour la classification (Occupation du sol)
var classification = L.tileLayer.wms("https://www.geotests.net/geoserver/mgoubert/wms", {
    layers: 'mgoubert:carte_strates', 
    format: 'image/png',
    transparent: true,
    opacity: 0.7,
}).addTo(map);

// Appel du flux WMS pour les bâtiments 
var batiments = L.tileLayer.wms("https://www.geotests.net/geoserver/mgoubert/wms", {
    layers: 'mgoubert:webmap_batiments',
    format: 'image/png',
    transparent: true,
});

// Appel du flux WMS pour le réseau routier
var routes = L.tileLayer.wms("https://www.geotests.net/geoserver/mgoubert/wms", {
    layers: 'mgoubert:webmap_routes',
    format: 'image/png',
    transparent: true,
});



/* 5. CONTRÔLEUR DE COUCHES (LAYER CONTROL) */

// Groupement des fonds de plan (exclusifs)
var baseMaps = {
    "Plan OpenStreetMap": osm,
    "Vue Satellite": satellite
};

// Initialisation et ajout dynamique des couches thématiques (Overlays)
var controlLayers = L.control.layers(baseMaps).addTo(map);
controlLayers.addOverlay(classification, "Classification Finale");
controlLayers.addOverlay(batiments, "Bâtiments");
controlLayers.addOverlay(routes, "Réseau routier");



/* 6. CHARGEMENT ASYNCHRONE WFS (VECTEURS INTERACTIFS COMMUNES) */

// URL du service WFS en format JSON
var urlCommunesWFS = "https://www.geotests.net/geoserver/mgoubert/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=mgoubert:webmap_communes&outputFormat=application/json";

// Utilisation de Fetch pour une requête asynchrone (évite le gel de l'interface)
fetch(urlCommunesWFS)
    .then(response => response.json())
    .then(data => {
        var coucheCommunes = L.geoJSON(data, {
            style: function(feature) {
                return { color: "#2c3e50", weight: 2, fillOpacity: 0.1, fillColor: "#34495e" };
            },
            onEachFeature: function(feature, layer) {
                // Construction dynamique de la Popup avec les attributs de la table
                var popupContent = "<div><h4>" + (feature.properties.nom_officiel || "Sans nom") + "</h4><hr>" +
                    "<strong>Population : </strong>" + (feature.properties.population || "N/A") + " per(s)<br>" +
                    "<strong>Code INSEE :</strong> " + (feature.properties.code_insee || "Inconnu") + "<br>" +
                    "<strong>Surface : </strong>" + (feature.properties.surface_en_ha || "N/A") + " ha</div>";
                layer.bindPopup(popupContent);
                
                // Feedback visuel au survol 
                layer.on('mouseover', function() { this.setStyle({ weight: 5, color: '#e67e22' }); });
                layer.on('mouseout', function() { this.setStyle({ weight: 2, color: '#2c3e50' }); });

                // Zoom automatique sur l'entité au clic
                layer.on('click', function(e) { map.fitBounds(e.target.getBounds(), { padding: [50, 50], maxZoom: 15 }); });
            }
        });
        controlLayers.addOverlay(coucheCommunes, "Limites Communes");
    })
    .catch(error => console.error("Erreur de chargement WFS :", error));



/* 7. INTERROGATION DU RASTER (WMS GETFEATUREINFO) */

// Écouteur de clic sur la carte pour interroger le pixel du raster
map.on('click', function (e) {
    var point = map.latLngToContainerPoint(e.latlng, map.getZoom());
    var size = map.getSize();

    // Construction de l'URL de requête GetFeatureInfo (GFI)
    var urlGFI = "https://www.geotests.net/geoserver/mgoubert/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo" +
                  "&LAYERS=mgoubert:carte_strates&QUERY_LAYERS=mgoubert:carte_strates" + 
                  "&BBOX=" + map.getBounds().toBBoxString() +
                  "&X=" + Math.round(point.x) + "&Y=" + Math.round(point.y) +
                  "&WIDTH=" + size.x + "&HEIGHT=" + size.y +
                  "&SRS=EPSG:4326&FORMAT=image/png&INFO_FORMAT=application/json";

    // Requête asynchrone pour récupérer la valeur du pixel
    fetch(urlGFI)
        .then(response => response.json())
        .then(data => {
            if (data.features && data.features.length > 0) {
                var val = data.features[0].properties.GRAY_INDEX || data.features[0].properties.value;
                var nomClasse = "";

                // Mapping des valeurs numériques vers les libellés thématiques
                switch (parseInt(val)) {
                    case 2: nomClasse = "Herbe"; break;
                    case 3: nomClasse = "Landes"; break;
                    case 4: nomClasse = "Forêt"; break;
                    default: nomClasse = "Autre (" + val + ")";
                }

                L.popup().setLatLng(e.latlng).setContent("<strong>Occupation :</strong> " + nomClasse).openOn(map);
            }
        });
});



/* 8. LOGIQUE DES CONTRÔLES PERSONNALISÉS */

// Gestion du curseur d'opacité de la couche classification
document.getElementById('slider').addEventListener('input', function() {
    classification.setOpacity(this.value);
});

// Gestion du bouton de recentrage (Vue initiale)
document.getElementById('home-button').addEventListener('click', function() {
    map.setView([48.4446859, -3.8011563], 12, { animate: true, duration: 1.5 });
});



/* 9. ATTRIBUTION ET SOURCES */

// Bloc d'information fixe en bas à gauche pour citer les sources et l'auteur
var sourcesControl = L.control({position: 'bottomleft'});
sourcesControl.onAdd = function (map) {
    var div = L.DomUtil.create('div', 'custom-sources');
    div.innerHTML = '<strong>Auteur :</strong> Matthieu GOUBERT, Master SIGMA <br>' +
                    '<strong>Sources :</strong> IGN BD TOPO, Classification Sentinel-2 (2023-2024)';
    L.DomEvent.disableClickPropagation(div); // Empêche l'interaction carte à travers la div
    return div;
};
sourcesControl.addTo(map);