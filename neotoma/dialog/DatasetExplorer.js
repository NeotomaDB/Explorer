define(["dojo/_base/declare", "neotoma/widget/Dialog", "dijit/_TemplatedMixin", "dojo/text!./template/datasetExplorer.html", "dijit/_WidgetsInTemplateMixin", "dojo/_base/lang", "dojo/_base/array", "dojo/topic", "dojo/dom-construct", "dojo/dom-class", "dojo/dom-geometry", "dojo/on", "dojo/window", "neotoma/form/DatasetExplorer", "dijit/layout/ContentPane"],
    function (declare, Dialog, _TemplatedMixin, template, _WidgetsInTemplateMixin, lang, array, topic, domConstruct, domClass, domGeometry, on, win) {
        // define widget
        return declare([Dialog,  _TemplatedMixin, _WidgetsInTemplateMixin], {
            templateString: template,
            minDatasetExplorerWidth: 520,
            minDatasetExplorerHeight: 300,
            resizeHandleSize: 8,
            _createResizeHandle: function (edge) {
                return domConstruct.create("div", {
                    "class": "datasetExplorerResizeHandle datasetExplorerResizeHandle" + edge,
                    title: "Drag to resize dataset window"
                }, this.domNode);
            },
            _resizeDatasetExplorer: function (width, height) {
                if (!this.datasetExplorer || !this.datasetExplorer.resize) {
                    return;
                }

                this.datasetExplorer.resize({
                    w: width,
                    h: height
                });

                var widgets = [
                    this.datasetExplorer.datasetExplorerTabsContainer,
                    this.datasetExplorer.tabContainer,
                    this.datasetExplorer.geoChronTabContainer,
                    this.datasetExplorer._samplesGrid,
                    this.datasetExplorer._samplesHeaderGrid,
                    this.datasetExplorer._geochronGrid
                ];

                array.forEach(widgets, function (widget) {
                    if (widget && widget.resize) {
                        widget.resize();
                    }
                });

                if (this.datasetExplorer._chronologyChart && this.datasetExplorer._chronologyChart.resize) {
                    this.datasetExplorer._chronologyChart.resize();
                }
            },
            _startResize: function (edge, evt) {
                try {
                    evt.preventDefault();
                    evt.stopPropagation();
                    this.bringToFront(this);

                    var viewPort = win.getBox();
                    var dialogPosition = domGeometry.position(this.domNode);
                    var contentPosition = domGeometry.position(this.datasetExplorer.domNode);
                    var frameWidth = Math.max(0, dialogPosition.w - contentPosition.w);
                    var frameHeight = Math.max(0, dialogPosition.h - contentPosition.h);
                    var startX = evt.pageX;
                    var startY = evt.pageY;
                    var startLeft = dialogPosition.x;
                    var startTop = dialogPosition.y;
                    var startWidth = contentPosition.w;
                    var startHeight = contentPosition.h;
                    var maxRightWidth = Math.max(this.minDatasetExplorerWidth, viewPort.w - startLeft - frameWidth - this.resizeHandleSize);
                    var maxLeftWidth = Math.max(this.minDatasetExplorerWidth, startWidth + startLeft - this.resizeHandleSize);
                    var maxHeight = Math.max(this.minDatasetExplorerHeight, viewPort.h - startTop - frameHeight - this.resizeHandleSize);
                    var moveHandle = null;
                    var upHandle = null;

                    domClass.add(this.domNode, "datasetExplorerResizing");

                    var stopResize = lang.hitch(this, function () {
                        domClass.remove(this.domNode, "datasetExplorerResizing");

                        if (moveHandle) {
                            moveHandle.remove();
                        }
                        if (upHandle) {
                            upHandle.remove();
                        }

                        var newPosition = domGeometry.position(this.domNode);
                        this._left = newPosition.x;
                        this._top = newPosition.y;
                        this._leftPercent = parseFloat(this._left / win.getBox().w);
                        this._topPercent = parseFloat(this._top / win.getBox().h);
                        this._initialWidth = newPosition.w;
                    });

                    var resize = lang.hitch(this, function (moveEvt) {
                        moveEvt.preventDefault();

                        var width = startWidth;
                        var height = startHeight;
                        var left = startLeft;

                        if (edge === "Right") {
                            width = Math.min(maxRightWidth, Math.max(this.minDatasetExplorerWidth, startWidth + moveEvt.pageX - startX));
                        } else if (edge === "Left") {
                            width = Math.min(maxLeftWidth, Math.max(this.minDatasetExplorerWidth, startWidth - (moveEvt.pageX - startX)));
                            left = Math.max(this.resizeHandleSize, startLeft + (startWidth - width));
                            this.domNode.style.left = left + "px";
                            this._relativePosition = {
                                x: left,
                                y: startTop
                            };
                        } else if (edge === "Bottom") {
                            height = Math.min(maxHeight, Math.max(this.minDatasetExplorerHeight, startHeight + moveEvt.pageY - startY));
                        }

                        this._resizeDatasetExplorer(width, height);
                    });

                    moveHandle = on(this.ownerDocument, "mousemove", resize);
                    upHandle = on(this.ownerDocument, "mouseup", stopResize);
                } catch (e) {
                    alert("Error in dialog/DatasetExplorer._startResize: " + e.message);
                }
            },
            _enableResizeHandles: function () {
                try {
                    array.forEach(["Left", "Right", "Bottom"], lang.hitch(this, function (edge) {
                        var handle = this._createResizeHandle(edge);
                        this.own(on(handle, "mousedown", lang.hitch(this, function (evt) {
                            this._startResize(edge, evt);
                        })));
                    }));
                } catch (e) {
                    alert("Error in dialog/DatasetExplorer._enableResizeHandles: " + e.message);
                }
            },
            onHide: function(evt) {
                this.inherited(arguments);
                // make sure samples tab is active
                this.datasetExplorer.showSamplesTab();
            },
            postCreate: function () {
                this.inherited(arguments);
                this._enableResizeHandles();

                // listen to show dialog
                topic.subscribe("datasetExplorer/show",
                    lang.hitch(this,function () {
                        this.show();
                    })
                );
            }
        });
});
