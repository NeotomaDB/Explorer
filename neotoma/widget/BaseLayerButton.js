define(["dojo/_base/declare", "dijit/form/ComboButton", "dojo/topic", "dijit/DropDownMenu", "dijit/RadioMenuItem", "dijit/MenuSeparator"],
    function (declare, ComboButton, topic, DropDownMenu, RadioMenuItem, MenuSeparator) {
        var changeViewMode = function (checked, mode, basemap) {
            if (!checked) {
                return;
            }

            topic.publish("neotoma/map/ViewModeChanged", {
                mode: mode,
                basemap: basemap
            });
        };

        // define widget
        return declare([ComboButton], {
            //templateString: template,
            postCreate: function () {
                this.inherited(arguments);

                // create drop down
                var dropDown = new DropDownMenu();

                // add menu items to drop down
                dropDown.addChild(new RadioMenuItem({
                    name: "osm.standard",
                    group: "map",
                    checked: true,
                    label: "OSM Standard",
                    onClick: function () {
                        changeViewMode(true, "mercator", "OSMStandard");
                    }
                }));

                dropDown.addChild(new RadioMenuItem({
                    name: "esri.worldtopo",
                    group: "map",
                    label: "ESRI World Topo",
                    onClick: function () {
                        changeViewMode(true, "mercator", "ESRIWorldTopo");
                    }
                }));

                dropDown.addChild(new RadioMenuItem({
                    name: "esri.satellite",
                    group: "map",
                    label: "ESRI Satellite",
                    onClick: function () {
                        changeViewMode(true, "mercator", "ESRISatellite");
                    }
                }));

                dropDown.addChild(new MenuSeparator());

                dropDown.addChild(new RadioMenuItem({
                    name: "arctic.view",
                    group: "map",
                    label: "Arctic View",
                    onClick: function () {
                        changeViewMode(true, "arctic");
                    }
                }));

                // add dropdown to combo button
                this.set("dropDown", dropDown);
            }
        });
    });
