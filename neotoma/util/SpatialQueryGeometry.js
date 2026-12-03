define([], function () {
    var WGS84 = "EPSG:4326";
    var ARCTIC = "EPSG:3413";

    function projectionCode(projection) {
        return typeof projection === "string" ? projection : projection.getCode();
    }

    function normalizeLongitude(longitude) {
        while (longitude > 180) {
            longitude -= 360;
        }
        while (longitude < -180) {
            longitude += 360;
        }
        return longitude;
    }

    function densifyRing(ring, subdivisions) {
        var denseRing = [];
        var segmentCount = Math.max(1, subdivisions || 1);

        for (var index = 0; index < ring.length - 1; index += 1) {
            var start = ring[index];
            var end = ring[index + 1];

            for (var step = 0; step < segmentCount; step += 1) {
                var fraction = step / segmentCount;
                denseRing.push([
                    start[0] + ((end[0] - start[0]) * fraction),
                    start[1] + ((end[1] - start[1]) * fraction)
                ]);
            }
        }

        denseRing.push(denseRing[0].slice());
        return denseRing;
    }

    function transformRing(ring, sourceProjection) {
        return ring.map(function (coordinate) {
            var transformed = ol.proj.transform(
                coordinate,
                sourceProjection,
                WGS84
            );

            return [
                normalizeLongitude(transformed[0]),
                Math.max(-90, Math.min(90, transformed[1]))
            ];
        });
    }

    function unwrapRing(ring) {
        var unwrapped = [ring[0].slice()];

        for (var index = 1; index < ring.length; index += 1) {
            var longitude = ring[index][0];
            var previousLongitude = unwrapped[index - 1][0];

            while (longitude - previousLongitude > 180) {
                longitude -= 360;
            }
            while (longitude - previousLongitude < -180) {
                longitude += 360;
            }

            unwrapped.push([longitude, ring[index][1]]);
        }

        return unwrapped;
    }

    function intersectVertical(start, end, longitude) {
        if (end[0] === start[0]) {
            return [longitude, start[1]];
        }

        var fraction = (longitude - start[0]) / (end[0] - start[0]);
        return [
            longitude,
            start[1] + ((end[1] - start[1]) * fraction)
        ];
    }

    function clipOpenRing(points, longitude, keepGreater) {
        if (points.length === 0) {
            return [];
        }

        var result = [];
        var previous = points[points.length - 1];
        var previousInside = keepGreater ? previous[0] >= longitude : previous[0] <= longitude;

        points.forEach(function (current) {
            var currentInside = keepGreater ? current[0] >= longitude : current[0] <= longitude;

            if (currentInside !== previousInside) {
                result.push(intersectVertical(previous, current, longitude));
            }
            if (currentInside) {
                result.push(current.slice());
            }

            previous = current;
            previousInside = currentInside;
        });

        return result;
    }

    function ringArea(ring) {
        var area = 0;
        for (var index = 0; index < ring.length - 1; index += 1) {
            area += (ring[index][0] * ring[index + 1][1]) -
                (ring[index + 1][0] * ring[index][1]);
        }
        return area / 2;
    }

    function splitAtAntimeridian(ring) {
        var unwrapped = unwrapRing(ring);
        var openRing = unwrapped.slice(0, -1);
        var longitudes = openRing.map(function (coordinate) {
            return coordinate[0];
        });
        var minLongitude = Math.min.apply(Math, longitudes);
        var maxLongitude = Math.max.apply(Math, longitudes);
        var centerShift = 360 * Math.round(((minLongitude + maxLongitude) / 2) / 360);

        openRing = openRing.map(function (coordinate) {
            return [coordinate[0] - centerShift, coordinate[1]];
        });
        minLongitude -= centerShift;
        maxLongitude -= centerShift;

        var firstWindow = Math.ceil((minLongitude - 180) / 360);
        var lastWindow = Math.floor((maxLongitude + 180) / 360);
        var polygonRings = [];

        for (var windowIndex = firstWindow; windowIndex <= lastWindow; windowIndex += 1) {
            var west = -180 + (360 * windowIndex);
            var east = 180 + (360 * windowIndex);
            var clipped = clipOpenRing(openRing, west, true);
            clipped = clipOpenRing(clipped, east, false);

            if (clipped.length >= 3) {
                clipped = clipped.map(function (coordinate) {
                    return [
                        normalizeLongitude(coordinate[0] - (360 * windowIndex)),
                        coordinate[1]
                    ];
                });
                clipped.push(clipped[0].slice());

                if (Math.abs(ringArea(clipped)) > 0.000000001) {
                    polygonRings.push(clipped);
                }
            }
        }

        return polygonRings;
    }

    function polarCapGeometry(ring, sourceProjection) {
        var transformedRing = transformRing(ring, sourceProjection);
        var boundary = [];
        var seamLatitudes = [];

        for (var index = 0; index < transformedRing.length - 1; index += 1) {
            var start = transformedRing[index];
            var end = transformedRing[index + 1];
            var endLongitude = end[0];

            if (Math.abs(endLongitude - start[0]) > 180) {
                if (endLongitude < start[0]) {
                    endLongitude += 360;
                } else {
                    endLongitude -= 360;
                }

                var seamLongitude = endLongitude > start[0] ? 180 : -180;
                var fraction = (seamLongitude - start[0]) / (endLongitude - start[0]);
                seamLatitudes.push(
                    start[1] + ((end[1] - start[1]) * fraction)
                );
            }

            if (start[0] > -180 && start[0] < 180) {
                boundary.push(start.slice());
            }
        }

        boundary.sort(function (left, right) {
            if (left[0] === right[0]) {
                return left[1] - right[1];
            }
            return left[0] - right[0];
        });

        // A convex Arctic view has one boundary latitude per longitude. If a
        // user-drawn polygon contributes more than one, retain the southern
        // edge so the query never drops an area that was selected.
        var consolidatedBoundary = [];
        boundary.forEach(function (coordinate) {
            var previous = consolidatedBoundary[consolidatedBoundary.length - 1];
            if (previous && Math.abs(previous[0] - coordinate[0]) < 0.000000001) {
                previous[1] = Math.min(previous[1], coordinate[1]);
            } else {
                consolidatedBoundary.push(coordinate);
            }
        });

        var seamLatitude = seamLatitudes.length > 0 ?
            Math.min.apply(Math, seamLatitudes) :
            Math.min.apply(Math, consolidatedBoundary.map(function (coordinate) {
                return coordinate[1];
            }));
        var polygonRing = [[-180, seamLatitude]]
            .concat(consolidatedBoundary)
            .concat([
                [180, seamLatitude],
                [180, 90],
                [-180, 90],
                [-180, seamLatitude]
            ]);

        return new ol.geom.Polygon([polygonRing]);
    }

    function polygonToWgs84(polygon, sourceProjection, subdivisions) {
        var sourceCode = projectionCode(sourceProjection);
        var ring = densifyRing(polygon.getCoordinates()[0], subdivisions || 16);

        // Longitude is undefined at the pole. Close a selection containing it
        // along latitude 90 while retaining its sampled southern boundary.
        if (sourceCode === ARCTIC && polygon.intersectsCoordinate([0, 0])) {
            return polarCapGeometry(ring, sourceProjection);
        }

        var transformedRing = transformRing(ring, sourceProjection);
        var polygonRings = splitAtAntimeridian(transformedRing);

        if (polygonRings.length === 1) {
            return new ol.geom.Polygon([polygonRings[0]]);
        }

        return new ol.geom.MultiPolygon(polygonRings.map(function (polygonRing) {
            return [polygonRing];
        }));
    }

    function extentToWgs84(extent, sourceProjection) {
        var polygon = ol.geom.Polygon.fromExtent(extent);
        return polygonToWgs84(polygon, sourceProjection, 32);
    }

    function geometryToWgs84(geometry, sourceProjection) {
        var polygon;
        var subdivisions;

        if (geometry.getType() === "Circle") {
            // A circle radius is expressed in source-projection units. Convert
            // it to a polygon before reprojection; transforming the Circle
            // directly would incorrectly turn a metre radius into degrees.
            polygon = ol.geom.Polygon.fromCircle(geometry, 64);
            subdivisions = 1;
        } else if (geometry.getType() === "Polygon") {
            polygon = geometry.clone();
            subdivisions = 16;
        } else {
            throw new Error("Unsupported spatial selection geometry: " + geometry.getType());
        }

        return polygonToWgs84(polygon, sourceProjection, subdivisions);
    }

    return {
        extentToWgs84: extentToWgs84,
        geometryToWgs84: geometryToWgs84
    };
});
