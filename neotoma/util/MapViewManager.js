define(["dojo/_base/declare", "dojo/_base/lang", "dojo/topic", "neotoma/util/GibsArcticLayer"],
    function (declare, lang, topic, GibsArcticLayer) {
        var ARCTIC_PROJECTION = "EPSG:3413";
        var MERCATOR_PROJECTION = "EPSG:3857";
        var ARCTIC_EXTENT = [-4194304, -4194304, 4194304, 4194304];
        var MERCATOR_BASE_LAYERS = ["OSMStandard", "ESRIWorldTopo", "ESRISatellite"];

        return declare(null, {
            map: null,
            arcticLayer: null,
            arcticLayerPromise: null,
            arcticProjectionAvailable: false,
            mercatorViewState: null,

            constructor: function (options) {
                this.map = options.map;
                this.arcticProjectionAvailable = this._registerArcticProjection();

                this.viewModeSubscription = topic.subscribe(
                    "neotoma/map/ViewModeChanged",
                    lang.hitch(this, this._viewModeChanged)
                );
            },

            _registerArcticProjection: function () {
                if (typeof proj4 === "undefined") {
                    console.warn("Proj4 is unavailable; Arctic View will be disabled.");
                    return false;
                }

                proj4.defs(
                    ARCTIC_PROJECTION,
                    "+proj=stere +lat_0=90 +lat_ts=70 +lon_0=-45 " +
                    "+x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs +type=crs"
                );
                ol.proj.proj4.register(proj4);

                var projection = ol.proj.get(ARCTIC_PROJECTION);
                projection.setExtent(ARCTIC_EXTENT);
                projection.setWorldExtent([-180, 38.807151, 180, 90]);
                return true;
            },

            _viewModeChanged: function (request) {
                request = request || {};

                if (request.mode === "arctic") {
                    this._switchToArctic();
                    return;
                }

                this._switchToMercator(request.basemap || "OSMStandard");
            },

            _ensureArcticLayer: function () {
                if (this.arcticLayer) {
                    return Promise.resolve(this.arcticLayer);
                }

                if (!this.arcticLayerPromise) {
                    this.arcticLayerPromise = GibsArcticLayer.createLayerGroup().then(
                        lang.hitch(this, function (layer) {
                            this.arcticLayer = layer;
                            this.arcticLayer.setZIndex(-1);
                            this.map.addLayer(this.arcticLayer);
                            return this.arcticLayer;
                        }),
                        lang.hitch(this, function (error) {
                            this.arcticLayerPromise = null;
                            throw error;
                        })
                    );
                }

                return this.arcticLayerPromise;
            },

            _switchToArctic: function () {
                if (!this.arcticProjectionAvailable) {
                    alert("Arctic View is unavailable because the projection library did not load.");
                    topic.publish("neotoma/map/ViewModeChangeFailed", {
                        mode: "arctic",
                        error: new Error("Proj4 is unavailable.")
                    });
                    return;
                }

                this._ensureArcticLayer().then(
                    lang.hitch(this, function () {
                        var oldView = this.map.getView();
                        var oldProjection = oldView.getProjection();

                        if (oldProjection.getCode() === ARCTIC_PROJECTION) {
                            this._setBaseLayerVisibility("GIBSArctic");
                            return;
                        }

                        this.mercatorViewState = {
                            center: oldView.getCenter().slice(0),
                            resolution: oldView.getResolution(),
                            rotation: oldView.getRotation()
                        };

                        var arcticProjection = ol.proj.get(ARCTIC_PROJECTION);
                        var candidateCenter = ol.proj.transform(
                            oldView.getCenter(),
                            oldProjection,
                            arcticProjection
                        );
                        var center = ol.extent.containsCoordinate(ARCTIC_EXTENT, candidateCenter) ?
                            candidateCenter : [0, 0];

                        this._transformVectorLayers(oldProjection, arcticProjection);
                        this.map.setView(new ol.View({
                            projection: arcticProjection,
                            center: center,
                            zoom: center[0] === 0 && center[1] === 0 ? 2 : undefined,
                            resolution: center[0] === 0 && center[1] === 0 ? undefined : oldView.getResolution(),
                            rotation: oldView.getRotation(),
                            extent: ARCTIC_EXTENT,
                            maxZoom: 9
                        }));
                        this._setBaseLayerVisibility("GIBSArctic");

                        topic.publish("neotoma/map/ViewModeApplied", {
                            mode: "arctic",
                            projection: ARCTIC_PROJECTION
                        });
                    }),
                    function (error) {
                        console.error("Unable to load NASA GIBS Arctic layers.", error);
                        alert("Arctic View could not load the NASA GIBS base map. Please try again.");
                        topic.publish("neotoma/map/ViewModeChangeFailed", {
                            mode: "arctic",
                            error: error
                        });
                    }
                );
            },

            _switchToMercator: function (baseLayerId) {
                if (MERCATOR_BASE_LAYERS.indexOf(baseLayerId) === -1) {
                    baseLayerId = "OSMStandard";
                }

                var oldView = this.map.getView();
                var oldProjection = oldView.getProjection();
                var mercatorProjection = ol.proj.get(MERCATOR_PROJECTION);

                if (oldProjection.getCode() !== MERCATOR_PROJECTION) {
                    this._transformVectorLayers(oldProjection, mercatorProjection);

                    var viewState = this.mercatorViewState || {
                        center: ol.proj.fromLonLat([0, 0]),
                        resolution: undefined,
                        rotation: 0
                    };

                    this.map.setView(new ol.View({
                        projection: mercatorProjection,
                        center: viewState.center,
                        resolution: viewState.resolution,
                        zoom: viewState.resolution === undefined ? 2 : undefined,
                        rotation: viewState.rotation
                    }));
                }

                this._setBaseLayerVisibility(baseLayerId);
                topic.publish("neotoma/map/ViewModeApplied", {
                    mode: "mercator",
                    projection: MERCATOR_PROJECTION,
                    basemap: baseLayerId
                });
            },

            _setBaseLayerVisibility: function (selectedLayerId) {
                this.map.getLayers().forEach(function (layer) {
                    if (layer.get("baseLayer")) {
                        layer.setVisible(layer.get("id") === selectedLayerId);
                    }
                });
            },

            _transformVectorLayers: function (sourceProjection, destinationProjection) {
                var transformedSources = [];
                var transformLayer = function (layer) {
                    if (layer instanceof ol.layer.Group) {
                        layer.getLayers().forEach(transformLayer);
                        return;
                    }

                    if (!(layer instanceof ol.layer.Vector) || layer.get("reprojectOnViewChange") === false) {
                        return;
                    }

                    var source = layer.getSource();
                    if (!source || !source.getFeatures) {
                        return;
                    }
                    if (transformedSources.indexOf(source) !== -1) {
                        return;
                    }
                    transformedSources.push(source);

                    source.getFeatures().forEach(function (feature) {
                        var geometry = feature.getGeometry();
                        if (geometry) {
                            geometry.transform(sourceProjection, destinationProjection);
                        }
                    });
                    source.changed();
                };

                this.map.getLayers().forEach(transformLayer);
            }
        });
    });
