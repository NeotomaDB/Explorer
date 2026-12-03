define([], function () {
    var serviceRoot = "https://gibs.earthdata.nasa.gov/wmts/epsg3413/best";
    var projectionCode = "EPSG:3413";
    var origin = [-4194304, 4194304];

    // GIBS is a public WMTS service and does not require an API key. These
    // grids mirror its EPSG:3413 capabilities document. The document itself
    // is not requested at runtime because it does not allow browser CORS.
    var matrixSets = {
        "500m": {
            resolutions: [8192, 4096, 2048, 1024, 512],
            matrixIds: ["0", "1", "2", "3", "4"]
        },
        "250m": {
            resolutions: [8192, 4096, 2048, 1024, 512, 256],
            matrixIds: ["0", "1", "2", "3", "4", "5"]
        }
    };

    var layerDefinitions = [
        {
            id: "BlueMarble_ShadedRelief_Bathymetry",
            title: "NASA Blue Marble Shaded Relief and Bathymetry",
            matrixSet: "500m",
            format: "image/jpeg",
            extension: "jpeg",
            attribution: "Imagery provided by NASA EOSDIS GIBS"
        },
        {
            id: "Coastlines",
            title: "NASA GIBS Coastlines",
            matrixSet: "250m",
            format: "image/png",
            extension: "png",
            attribution: "Coastlines provided by NASA EOSDIS GIBS"
        },
        {
            id: "Reference_Features",
            title: "NASA GIBS Reference Features",
            matrixSet: "250m",
            format: "image/png",
            extension: "png",
            attribution: "Reference features provided by NASA EOSDIS GIBS and OpenStreetMap contributors"
        },
        {
            id: "Reference_Labels",
            title: "NASA GIBS Reference Labels",
            matrixSet: "250m",
            format: "image/png",
            extension: "png",
            attribution: "Reference labels provided by NASA EOSDIS GIBS and OpenStreetMap contributors"
        }
    ];

    var createTileGrid = function (matrixSetId) {
        var matrixSet = matrixSets[matrixSetId];
        return new ol.tilegrid.WMTS({
            origin: origin,
            resolutions: matrixSet.resolutions,
            matrixIds: matrixSet.matrixIds,
            tileSize: 512
        });
    };

    var createTileLayer = function (definition) {
        var tileUrl = serviceRoot + "/" + definition.id +
            "/default/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}." +
            definition.extension;

        return new ol.layer.Tile({
            source: new ol.source.WMTS({
                url: tileUrl,
                layer: definition.id,
                matrixSet: definition.matrixSet,
                format: definition.format,
                projection: projectionCode,
                requestEncoding: "REST",
                style: "default",
                tileGrid: createTileGrid(definition.matrixSet),
                wrapX: false,
                crossOrigin: "anonymous",
                attributions: [definition.attribution]
            }),
            title: definition.title,
            properties: {
                id: definition.id
            }
        });
    };

    return {
        serviceRoot: serviceRoot,

        createLayerGroup: function () {
            var layers = layerDefinitions.map(createTileLayer);

            return Promise.resolve(new ol.layer.Group({
                layers: layers,
                visible: false,
                properties: {
                    id: "GIBSArctic",
                    baseLayer: true,
                    projection: projectionCode
                }
            }));
        }
    };
});
