/*! @metaverse/hub-sdk 0.17.3 IIFE global HubSDK. Built from packages/hub-sdk/src. Not a CDN import. */
"use strict";
var HubSDK = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __esm = (fn, res, err) => function __init() {
    if (err) throw err[0];
    try {
      return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
    } catch (e) {
      throw err = [e], e;
    }
  };
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // packages/hub-sdk/src/third_party/modern-screenshot.js
  var modern_screenshot_exports = {};
  __export(modern_screenshot_exports, {
    createContext: () => createContext,
    destroyContext: () => destroyContext,
    domToBlob: () => domToBlob,
    domToCanvas: () => domToCanvas,
    domToDataUrl: () => domToDataUrl,
    domToForeignObjectSvg: () => domToForeignObjectSvg,
    domToImage: () => domToImage,
    domToJpeg: () => domToJpeg,
    domToPixel: () => domToPixel,
    domToPng: () => domToPng,
    domToSvg: () => domToSvg,
    domToWebp: () => domToWebp,
    loadMedia: () => loadMedia,
    waitUntilLoad: () => waitUntilLoad
  });
  function changeJpegDpi(uint8Array, dpi) {
    uint8Array[13] = 1;
    uint8Array[14] = dpi >> 8;
    uint8Array[15] = dpi & 255;
    uint8Array[16] = dpi >> 8;
    uint8Array[17] = dpi & 255;
    return uint8Array;
  }
  function createPngDataTable() {
    const crcTable = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
      }
      crcTable[n] = c;
    }
    return crcTable;
  }
  function calcCrc(uint8Array) {
    let c = -1;
    if (!pngDataTable)
      pngDataTable = createPngDataTable();
    for (let n = 0; n < uint8Array.length; n++) {
      c = pngDataTable[(c ^ uint8Array[n]) & 255] ^ c >>> 8;
    }
    return c ^ -1;
  }
  function searchStartOfPhys(uint8Array) {
    const length = uint8Array.length - 1;
    for (let i = length; i >= 4; i--) {
      if (uint8Array[i - 4] === 9 && uint8Array[i - 3] === _P && uint8Array[i - 2] === _H && uint8Array[i - 1] === _Y && uint8Array[i] === _S) {
        return i - 3;
      }
    }
    return 0;
  }
  function changePngDpi(uint8Array, dpi, overwritepHYs = false) {
    const physChunk = new Uint8Array(13);
    dpi *= 39.3701;
    physChunk[0] = _P;
    physChunk[1] = _H;
    physChunk[2] = _Y;
    physChunk[3] = _S;
    physChunk[4] = dpi >>> 24;
    physChunk[5] = dpi >>> 16;
    physChunk[6] = dpi >>> 8;
    physChunk[7] = dpi & 255;
    physChunk[8] = physChunk[4];
    physChunk[9] = physChunk[5];
    physChunk[10] = physChunk[6];
    physChunk[11] = physChunk[7];
    physChunk[12] = 1;
    const crc = calcCrc(physChunk);
    const crcChunk = new Uint8Array(4);
    crcChunk[0] = crc >>> 24;
    crcChunk[1] = crc >>> 16;
    crcChunk[2] = crc >>> 8;
    crcChunk[3] = crc & 255;
    if (overwritepHYs) {
      const startingIndex = searchStartOfPhys(uint8Array);
      uint8Array.set(physChunk, startingIndex);
      uint8Array.set(crcChunk, startingIndex + 13);
      return uint8Array;
    } else {
      const chunkLength = new Uint8Array(4);
      chunkLength[0] = 0;
      chunkLength[1] = 0;
      chunkLength[2] = 0;
      chunkLength[3] = 9;
      const finalHeader = new Uint8Array(54);
      finalHeader.set(uint8Array, 0);
      finalHeader.set(chunkLength, 33);
      finalHeader.set(physChunk, 37);
      finalHeader.set(crcChunk, 50);
      return finalHeader;
    }
  }
  function detectPhysChunkFromDataUrl(dataUrl) {
    let b64index = dataUrl.indexOf(b64PhysSignature1);
    if (b64index === -1) {
      b64index = dataUrl.indexOf(b64PhysSignature2);
    }
    if (b64index === -1) {
      b64index = dataUrl.indexOf(b64PhysSignature3);
    }
    return b64index;
  }
  function supportWebp(ownerDocument) {
    const canvas = ownerDocument?.createElement?.("canvas");
    if (canvas) {
      canvas.height = canvas.width = 1;
    }
    return Boolean(canvas) && "toDataURL" in canvas && Boolean(canvas.toDataURL("image/webp").includes("image/webp"));
  }
  function resolveUrl(url, baseUrl) {
    if (url.match(/^[a-z]+:\/\//i))
      return url;
    if (IN_BROWSER && url.match(/^\/\//))
      return window.location.protocol + url;
    if (url.match(/^[a-z]+:/i))
      return url;
    if (!IN_BROWSER)
      return url;
    const doc = getDocument().implementation.createHTMLDocument();
    const base = doc.createElement("base");
    const a = doc.createElement("a");
    doc.head.appendChild(base);
    doc.body.appendChild(a);
    if (baseUrl)
      base.href = baseUrl;
    a.href = url;
    return a.href;
  }
  function getDocument(target) {
    return (target && isElementNode(target) ? target?.ownerDocument : target) ?? window.document;
  }
  function createSvg(width, height, ownerDocument) {
    const svg = getDocument(ownerDocument).createElementNS(XMLNS, "svg");
    svg.setAttributeNS(null, "width", width.toString());
    svg.setAttributeNS(null, "height", height.toString());
    svg.setAttributeNS(null, "viewBox", `0 0 ${width} ${height}`);
    return svg;
  }
  function svgToDataUrl(svg, removeControlCharacter) {
    let xhtml = new XMLSerializer().serializeToString(svg);
    if (removeControlCharacter) {
      xhtml = xhtml.replace(/[\u0000-\u0008\v\f\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu, "");
    }
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xhtml)}`;
  }
  async function canvasToBlob(canvas, type = "image/png", quality = 1) {
    try {
      return await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error("Blob is null"));
          }
        }, type, quality);
      });
    } catch (error) {
      if (SUPPORT_ATOB) {
        return dataUrlToBlob(canvas.toDataURL(type, quality));
      }
      throw error;
    }
  }
  function dataUrlToBlob(dataUrl) {
    const [header, base64] = dataUrl.split(",");
    const type = header.match(/data:(.+);/)?.[1] ?? void 0;
    const decoded = window.atob(base64);
    const length = decoded.length;
    const buffer = new Uint8Array(length);
    for (let i = 0; i < length; i += 1) {
      buffer[i] = decoded.charCodeAt(i);
    }
    return new Blob([buffer], { type });
  }
  function readBlob(blob, type) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.onabort = () => reject(new Error(`Failed read blob to ${type}`));
      if (type === "dataUrl") {
        reader.readAsDataURL(blob);
      } else if (type === "arrayBuffer") {
        reader.readAsArrayBuffer(blob);
      }
    });
  }
  function createImage(url, ownerDocument) {
    const img = getDocument(ownerDocument).createElement("img");
    img.decoding = "sync";
    img.loading = "eager";
    img.src = url;
    return img;
  }
  function loadMedia(media, options) {
    return new Promise((resolve) => {
      const { timeout, ownerDocument, onError: userOnError, onWarn } = options ?? {};
      const node = typeof media === "string" ? createImage(media, getDocument(ownerDocument)) : media;
      let timer = null;
      let removeEventListeners = null;
      function onResolve() {
        resolve(node);
        timer && clearTimeout(timer);
        removeEventListeners?.();
      }
      if (timeout) {
        timer = setTimeout(onResolve, timeout);
      }
      if (isVideoElement(node)) {
        const currentSrc = node.currentSrc || node.src;
        if (!currentSrc) {
          if (node.poster) {
            return loadMedia(node.poster, options).then(resolve);
          }
          return onResolve();
        }
        if (node.readyState >= 2) {
          return onResolve();
        }
        const onLoadeddata = onResolve;
        const onError = (error) => {
          onWarn?.(
            "Failed video load",
            currentSrc,
            error
          );
          userOnError?.(error);
          onResolve();
        };
        removeEventListeners = () => {
          node.removeEventListener("loadeddata", onLoadeddata);
          node.removeEventListener("error", onError);
        };
        node.addEventListener("loadeddata", onLoadeddata, { once: true });
        node.addEventListener("error", onError, { once: true });
      } else {
        const currentSrc = isSVGImageElementNode(node) ? node.href.baseVal : node.currentSrc || node.src;
        if (!currentSrc) {
          return onResolve();
        }
        const onLoad = async () => {
          if (isImageElement(node) && "decode" in node) {
            try {
              await node.decode();
            } catch (error) {
              onWarn?.(
                "Failed to decode image, trying to render anyway",
                node.dataset.originalSrc || currentSrc,
                error
              );
            }
          }
          onResolve();
        };
        const onError = (error) => {
          onWarn?.(
            "Failed image load",
            node.dataset.originalSrc || currentSrc,
            error
          );
          onResolve();
        };
        if (isImageElement(node) && node.complete) {
          return onLoad();
        }
        removeEventListeners = () => {
          node.removeEventListener("load", onLoad);
          node.removeEventListener("error", onError);
        };
        node.addEventListener("load", onLoad, { once: true });
        node.addEventListener("error", onError, { once: true });
      }
    });
  }
  async function waitUntilLoad(node, options) {
    if (isHTMLElementNode(node)) {
      if (isImageElement(node) || isVideoElement(node)) {
        await loadMedia(node, options);
      } else {
        await Promise.all(
          ["img", "video"].flatMap((selectors) => {
            return Array.from(node.querySelectorAll(selectors)).map((el) => loadMedia(el, options));
          })
        );
      }
    }
  }
  function splitFontFamily(fontFamily) {
    return fontFamily?.split(",").map((val) => val.trim().replace(/"|'/g, "").toLowerCase()).filter(Boolean);
  }
  function createLogger(debug) {
    const prefix = `${PREFIX}[#${uid}]`;
    uid++;
    return {
      // eslint-disable-next-line no-console
      time: (label) => debug && console.time(`${prefix} ${label}`),
      // eslint-disable-next-line no-console
      timeEnd: (label) => debug && console.timeEnd(`${prefix} ${label}`),
      warn: (...args) => debug && consoleWarn(...args)
    };
  }
  function getDefaultRequestInit(bypassingCache) {
    return {
      cache: bypassingCache ? "no-cache" : "force-cache"
    };
  }
  async function orCreateContext(node, options) {
    return isContext(node) ? node : createContext(node, { ...options, autoDestruct: true });
  }
  async function createContext(node, options) {
    const { scale = 1, workerUrl, workerNumber = 1 } = options || {};
    const debug = Boolean(options?.debug);
    const features = options?.features ?? true;
    const ownerDocument = node.ownerDocument ?? (IN_BROWSER ? window.document : void 0);
    const ownerWindow = node.ownerDocument?.defaultView ?? (IN_BROWSER ? window : void 0);
    const requests = /* @__PURE__ */ new Map();
    const context = {
      // Options
      width: 0,
      height: 0,
      quality: 1,
      type: "image/png",
      scale,
      backgroundColor: null,
      style: null,
      filter: null,
      maximumCanvasSize: 0,
      timeout: 3e4,
      progress: null,
      debug,
      fetch: {
        requestInit: getDefaultRequestInit(options?.fetch?.bypassingCache),
        placeholderImage: "data:image/png;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
        bypassingCache: false,
        ...options?.fetch
      },
      fetchFn: null,
      font: {},
      drawImageInterval: 100,
      workerUrl: null,
      workerNumber,
      onCloneEachNode: null,
      onCloneNode: null,
      onEmbedNode: null,
      onCreateForeignObjectSvg: null,
      includeStyleProperties: null,
      autoDestruct: false,
      ...options,
      // InternalContext
      __CONTEXT__: true,
      log: createLogger(debug),
      node,
      ownerDocument,
      ownerWindow,
      dpi: scale === 1 ? null : 96 * scale,
      svgStyleElement: createStyleElement(ownerDocument),
      svgDefsElement: ownerDocument?.createElementNS(XMLNS, "defs"),
      svgStyles: /* @__PURE__ */ new Map(),
      defaultComputedStyles: /* @__PURE__ */ new Map(),
      workers: [
        ...Array.from({
          length: SUPPORT_WEB_WORKER && workerUrl && workerNumber ? workerNumber : 0
        })
      ].map(() => {
        try {
          const worker = new Worker(workerUrl);
          worker.onmessage = async (event) => {
            const { url, result } = event.data;
            if (result) {
              requests.get(url)?.resolve?.(result);
            } else {
              requests.get(url)?.reject?.(new Error(`Error receiving message from worker: ${url}`));
            }
          };
          worker.onmessageerror = (event) => {
            const { url } = event.data;
            requests.get(url)?.reject?.(new Error(`Error receiving message from worker: ${url}`));
          };
          return worker;
        } catch (error) {
          context.log.warn("Failed to new Worker", error);
          return null;
        }
      }).filter(Boolean),
      fontFamilies: /* @__PURE__ */ new Map(),
      fontCssTexts: /* @__PURE__ */ new Map(),
      acceptOfImage: `${[
        supportWebp(ownerDocument) && "image/webp",
        "image/svg+xml",
        "image/*",
        "*/*"
      ].filter(Boolean).join(",")};q=0.8`,
      requests,
      drawImageCount: 0,
      tasks: [],
      features,
      isEnable: (key) => {
        if (key === "restoreScrollPosition") {
          return typeof features === "boolean" ? false : features[key] ?? false;
        }
        if (typeof features === "boolean") {
          return features;
        }
        return features[key] ?? true;
      },
      shadowRoots: []
    };
    context.log.time("wait until load");
    await waitUntilLoad(node, { timeout: context.timeout, onWarn: context.log.warn });
    context.log.timeEnd("wait until load");
    const { width, height } = resolveBoundingBox(node, context);
    context.width = width;
    context.height = height;
    return context;
  }
  function createStyleElement(ownerDocument) {
    if (!ownerDocument)
      return void 0;
    const style = ownerDocument.createElement("style");
    const cssText = style.ownerDocument.createTextNode(`
.______background-clip--text {
  background-clip: text;
  -webkit-background-clip: text;
}
`);
    style.appendChild(cssText);
    return style;
  }
  function resolveBoundingBox(node, context) {
    let { width, height } = context;
    if (isElementNode(node) && (!width || !height)) {
      const box = node.getBoundingClientRect();
      width = width || box.width || Number(node.getAttribute("width")) || 0;
      height = height || box.height || Number(node.getAttribute("height")) || 0;
    }
    return { width, height };
  }
  async function imageToCanvas(image, context) {
    const {
      log,
      timeout,
      drawImageCount,
      drawImageInterval
    } = context;
    log.time("image to canvas");
    const loaded = await loadMedia(image, { timeout, onWarn: context.log.warn });
    const { canvas, context2d } = createCanvas(image.ownerDocument, context);
    const drawImage = () => {
      try {
        context2d?.drawImage(loaded, 0, 0, canvas.width, canvas.height);
      } catch (error) {
        context.log.warn("Failed to drawImage", error);
      }
    };
    drawImage();
    if (context.isEnable("fixSvgXmlDecode")) {
      for (let i = 0; i < drawImageCount; i++) {
        await new Promise((resolve) => {
          setTimeout(() => {
            context2d?.clearRect(0, 0, canvas.width, canvas.height);
            drawImage();
            resolve();
          }, i + drawImageInterval);
        });
      }
    }
    context.drawImageCount = 0;
    log.timeEnd("image to canvas");
    return canvas;
  }
  function createCanvas(ownerDocument, context) {
    const { width, height, scale, backgroundColor, maximumCanvasSize: max } = context;
    const canvas = ownerDocument.createElement("canvas");
    canvas.width = Math.floor(width * scale);
    canvas.height = Math.floor(height * scale);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    if (max) {
      if (canvas.width > max || canvas.height > max) {
        if (canvas.width > max && canvas.height > max) {
          if (canvas.width > canvas.height) {
            canvas.height *= max / canvas.width;
            canvas.width = max;
          } else {
            canvas.width *= max / canvas.height;
            canvas.height = max;
          }
        } else if (canvas.width > max) {
          canvas.height *= max / canvas.width;
          canvas.width = max;
        } else {
          canvas.width *= max / canvas.height;
          canvas.height = max;
        }
      }
    }
    const context2d = canvas.getContext("2d");
    if (context2d && backgroundColor) {
      context2d.fillStyle = backgroundColor;
      context2d.fillRect(0, 0, canvas.width, canvas.height);
    }
    return { canvas, context2d };
  }
  function cloneCanvas(canvas, context) {
    if (canvas.ownerDocument) {
      try {
        const dataURL = canvas.toDataURL();
        if (dataURL !== "data:,") {
          return createImage(dataURL, canvas.ownerDocument);
        }
      } catch (error) {
        context.log.warn("Failed to clone canvas", error);
      }
    }
    const cloned = canvas.cloneNode(false);
    const ctx = canvas.getContext("2d");
    const clonedCtx = cloned.getContext("2d");
    try {
      if (ctx && clonedCtx) {
        clonedCtx.putImageData(
          ctx.getImageData(0, 0, canvas.width, canvas.height),
          0,
          0
        );
      }
      return cloned;
    } catch (error) {
      context.log.warn("Failed to clone canvas", error);
    }
    return cloned;
  }
  function cloneIframe(iframe, context) {
    try {
      if (iframe?.contentDocument?.documentElement) {
        return cloneNode(iframe.contentDocument.documentElement, context);
      }
    } catch (error) {
      context.log.warn("Failed to clone iframe", error);
    }
    return iframe.cloneNode(false);
  }
  function cloneImage(image) {
    const cloned = image.cloneNode(false);
    if (image.currentSrc && image.currentSrc !== image.src) {
      cloned.src = image.currentSrc;
      cloned.srcset = "";
    }
    if (cloned.loading === "lazy") {
      cloned.loading = "eager";
    }
    return cloned;
  }
  async function cloneVideo(video, context) {
    if (video.ownerDocument && !video.currentSrc && video.poster) {
      return createImage(video.poster, video.ownerDocument);
    }
    const cloned = video.cloneNode(false);
    cloned.crossOrigin = "anonymous";
    if (video.currentSrc && video.currentSrc !== video.src) {
      cloned.src = video.currentSrc;
    }
    const ownerDocument = cloned.ownerDocument;
    if (ownerDocument) {
      let canPlay = true;
      await loadMedia(cloned, { onError: () => canPlay = false, onWarn: context.log.warn });
      if (!canPlay) {
        if (video.poster) {
          return createImage(video.poster, video.ownerDocument);
        }
        return cloned;
      }
      cloned.currentTime = video.currentTime;
      await new Promise((resolve) => {
        cloned.addEventListener("seeked", resolve, { once: true });
      });
      const canvas = ownerDocument.createElement("canvas");
      canvas.width = video.offsetWidth;
      canvas.height = video.offsetHeight;
      try {
        const ctx = canvas.getContext("2d");
        if (ctx)
          ctx.drawImage(cloned, 0, 0, canvas.width, canvas.height);
      } catch (error) {
        context.log.warn("Failed to clone video", error);
        if (video.poster) {
          return createImage(video.poster, video.ownerDocument);
        }
        return cloned;
      }
      return cloneCanvas(canvas, context);
    }
    return cloned;
  }
  function cloneElement(node, context) {
    if (isCanvasElement(node)) {
      return cloneCanvas(node, context);
    }
    if (isIFrameElement(node)) {
      return cloneIframe(node, context);
    }
    if (isImageElement(node)) {
      return cloneImage(node);
    }
    if (isVideoElement(node)) {
      return cloneVideo(node, context);
    }
    return node.cloneNode(false);
  }
  function getSandBox(context) {
    let sandbox = context.sandbox;
    if (!sandbox) {
      const { ownerDocument } = context;
      try {
        if (ownerDocument) {
          sandbox = ownerDocument.createElement("iframe");
          sandbox.id = `__SANDBOX__${uuid()}`;
          sandbox.width = "0";
          sandbox.height = "0";
          sandbox.style.visibility = "hidden";
          sandbox.style.position = "fixed";
          ownerDocument.body.appendChild(sandbox);
          sandbox.srcdoc = '<!DOCTYPE html><meta charset="UTF-8"><title></title><body>';
          context.sandbox = sandbox;
        }
      } catch (error) {
        context.log.warn("Failed to getSandBox", error);
      }
    }
    return sandbox;
  }
  function getDefaultStyle(node, pseudoElement, context) {
    const { defaultComputedStyles } = context;
    const nodeName = node.nodeName.toLowerCase();
    const isSvgNode = isSVGElementNode(node) && nodeName !== "svg";
    const attributes = isSvgNode ? includedAttributes.map((name) => [name, node.getAttribute(name)]).filter(([, value]) => value !== null) : [];
    const key = [
      isSvgNode && "svg",
      nodeName,
      attributes.map((name, value) => `${name}=${value}`).join(","),
      pseudoElement
    ].filter(Boolean).join(":");
    if (defaultComputedStyles.has(key))
      return defaultComputedStyles.get(key);
    const sandbox = getSandBox(context);
    const sandboxWindow = sandbox?.contentWindow;
    if (!sandboxWindow)
      return /* @__PURE__ */ new Map();
    const sandboxDocument = sandboxWindow?.document;
    let root;
    let el;
    if (isSvgNode) {
      root = sandboxDocument.createElementNS(XMLNS, "svg");
      el = root.ownerDocument.createElementNS(root.namespaceURI, nodeName);
      attributes.forEach(([name, value]) => {
        el.setAttributeNS(null, name, value);
      });
      root.appendChild(el);
    } else {
      root = el = sandboxDocument.createElement(nodeName);
    }
    el.textContent = " ";
    sandboxDocument.body.appendChild(root);
    const computedStyle = sandboxWindow.getComputedStyle(el, pseudoElement);
    const styles = /* @__PURE__ */ new Map();
    for (let len = computedStyle.length, i = 0; i < len; i++) {
      const name = computedStyle.item(i);
      if (ignoredStyles.includes(name))
        continue;
      styles.set(name, computedStyle.getPropertyValue(name));
    }
    sandboxDocument.body.removeChild(root);
    defaultComputedStyles.set(key, styles);
    return styles;
  }
  function getDiffStyle(style, defaultStyle, includeStyleProperties) {
    const diffStyle = /* @__PURE__ */ new Map();
    const prefixs = [];
    const prefixTree = /* @__PURE__ */ new Map();
    if (includeStyleProperties) {
      for (const name of includeStyleProperties) {
        applyTo(name);
      }
    } else {
      for (let len = style.length, i = 0; i < len; i++) {
        const name = style.item(i);
        applyTo(name);
      }
    }
    for (let len = prefixs.length, i = 0; i < len; i++) {
      prefixTree.get(prefixs[i])?.forEach((value, name) => diffStyle.set(name, value));
    }
    function applyTo(name) {
      const value = style.getPropertyValue(name);
      const priority = style.getPropertyPriority(name);
      const subIndex = name.lastIndexOf("-");
      const prefix = subIndex > -1 ? name.substring(0, subIndex) : void 0;
      if (prefix) {
        let map = prefixTree.get(prefix);
        if (!map) {
          map = /* @__PURE__ */ new Map();
          prefixTree.set(prefix, map);
        }
        map.set(name, [value, priority]);
      }
      if (defaultStyle.get(name) === value && !priority)
        return;
      if (prefix) {
        prefixs.push(prefix);
      } else {
        diffStyle.set(name, [value, priority]);
      }
    }
    return diffStyle;
  }
  function copyCssStyles(node, cloned, isRoot, context) {
    const { ownerWindow, includeStyleProperties, currentParentNodeStyle } = context;
    const clonedStyle = cloned.style;
    const computedStyle = ownerWindow.getComputedStyle(node);
    const defaultStyle = getDefaultStyle(node, null, context);
    currentParentNodeStyle?.forEach((_, key) => {
      defaultStyle.delete(key);
    });
    const style = getDiffStyle(computedStyle, defaultStyle, includeStyleProperties);
    style.delete("transition-property");
    style.delete("all");
    style.delete("d");
    style.delete("content");
    if (isRoot) {
      style.delete("position");
      style.delete("margin-top");
      style.delete("margin-right");
      style.delete("margin-bottom");
      style.delete("margin-left");
      style.delete("margin-block-start");
      style.delete("margin-block-end");
      style.delete("margin-inline-start");
      style.delete("margin-inline-end");
      style.set("box-sizing", ["border-box", ""]);
    }
    if (style.get("background-clip")?.[0] === "text") {
      cloned.classList.add("______background-clip--text");
    }
    if (IN_CHROME) {
      if (!style.has("font-kerning"))
        style.set("font-kerning", ["normal", ""]);
      if ((style.get("overflow-x")?.[0] === "hidden" || style.get("overflow-y")?.[0] === "hidden") && style.get("text-overflow")?.[0] === "ellipsis" && node.scrollWidth === node.clientWidth) {
        style.set("text-overflow", ["clip", ""]);
      }
    }
    for (let len = clonedStyle.length, i = 0; i < len; i++) {
      clonedStyle.removeProperty(clonedStyle.item(i));
    }
    style.forEach(([value, priority], name) => {
      clonedStyle.setProperty(name, value, priority);
    });
    return style;
  }
  function copyInputValue(node, cloned) {
    if (isTextareaElement(node) || isInputElement(node) || isSelectElement(node)) {
      cloned.setAttribute("value", node.value);
    }
  }
  function copyPseudoClass(node, cloned, copyScrollbar, context, addWordToFontFamilies) {
    const { ownerWindow, svgStyleElement, svgStyles, currentNodeStyle } = context;
    if (!svgStyleElement || !ownerWindow)
      return;
    function copyBy(pseudoClass) {
      const computedStyle = ownerWindow.getComputedStyle(node, pseudoClass);
      let content = computedStyle.getPropertyValue("content");
      if (!content || content === "none")
        return;
      addWordToFontFamilies?.(content);
      content = content.replace(/(')|(")|(counter\(.+\))/g, "");
      const klasses = [uuid()];
      const defaultStyle = getDefaultStyle(node, pseudoClass, context);
      currentNodeStyle?.forEach((_, key) => {
        defaultStyle.delete(key);
      });
      const style = getDiffStyle(computedStyle, defaultStyle, context.includeStyleProperties);
      style.delete("content");
      style.delete("-webkit-locale");
      if (style.get("background-clip")?.[0] === "text") {
        cloned.classList.add("______background-clip--text");
      }
      const cloneStyle = [
        `content: '${content}';`
      ];
      style.forEach(([value, priority], name) => {
        cloneStyle.push(`${name}: ${value}${priority ? " !important" : ""};`);
      });
      if (cloneStyle.length === 1)
        return;
      try {
        cloned.className = [cloned.className, ...klasses].join(" ");
      } catch (err) {
        context.log.warn("Failed to copyPseudoClass", err);
        return;
      }
      const cssText = cloneStyle.join("\n  ");
      let allClasses = svgStyles.get(cssText);
      if (!allClasses) {
        allClasses = [];
        svgStyles.set(cssText, allClasses);
      }
      allClasses.push(`.${klasses[0]}${pseudoClass}`);
    }
    pseudoClasses.forEach(copyBy);
    if (copyScrollbar)
      scrollbarPseudoClasses.forEach(copyBy);
  }
  async function appendChildNode(node, cloned, child, context, addWordToFontFamilies) {
    if (isElementNode(child) && (isStyleElement(child) || isScriptElement(child)))
      return;
    if (context.filter && !context.filter(child))
      return;
    if (excludeParentNodes.has(cloned.nodeName) || excludeParentNodes.has(child.nodeName)) {
      context.currentParentNodeStyle = void 0;
    } else {
      context.currentParentNodeStyle = context.currentNodeStyle;
    }
    const childCloned = await cloneNode(child, context, false, addWordToFontFamilies);
    if (context.isEnable("restoreScrollPosition")) {
      restoreScrollPosition(node, childCloned);
    }
    cloned.appendChild(childCloned);
  }
  async function cloneChildNodes(node, cloned, context, addWordToFontFamilies) {
    let firstChild = node.firstChild;
    if (isElementNode(node)) {
      if (node.shadowRoot) {
        firstChild = node.shadowRoot?.firstChild;
        context.shadowRoots.push(node.shadowRoot);
      }
    }
    for (let child = firstChild; child; child = child.nextSibling) {
      if (isCommentNode(child))
        continue;
      if (isElementNode(child) && isSlotElement(child) && typeof child.assignedNodes === "function") {
        const nodes = child.assignedNodes();
        for (let i = 0; i < nodes.length; i++) {
          await appendChildNode(node, cloned, nodes[i], context, addWordToFontFamilies);
        }
      } else {
        await appendChildNode(node, cloned, child, context, addWordToFontFamilies);
      }
    }
  }
  function restoreScrollPosition(node, chlidCloned) {
    if (!isHTMLElementNode(node) || !isHTMLElementNode(chlidCloned))
      return;
    const { scrollTop, scrollLeft } = node;
    if (!scrollTop && !scrollLeft) {
      return;
    }
    const { transform } = chlidCloned.style;
    const matrix = new DOMMatrix(transform);
    const { a, b, c, d } = matrix;
    matrix.a = 1;
    matrix.b = 0;
    matrix.c = 0;
    matrix.d = 1;
    matrix.translateSelf(-scrollLeft, -scrollTop);
    matrix.a = a;
    matrix.b = b;
    matrix.c = c;
    matrix.d = d;
    chlidCloned.style.transform = matrix.toString();
  }
  function applyCssStyleWithOptions(cloned, context) {
    const { backgroundColor, width, height, style: styles } = context;
    const clonedStyle = cloned.style;
    if (backgroundColor)
      clonedStyle.setProperty("background-color", backgroundColor, "important");
    if (width)
      clonedStyle.setProperty("width", `${width}px`, "important");
    if (height)
      clonedStyle.setProperty("height", `${height}px`, "important");
    if (styles) {
      for (const name in styles) clonedStyle[name] = styles[name];
    }
  }
  async function cloneNode(node, context, isRoot = false, addWordToFontFamilies) {
    const { ownerDocument, ownerWindow, fontFamilies, onCloneEachNode } = context;
    if (ownerDocument && isTextNode(node)) {
      if (addWordToFontFamilies && /\S/.test(node.data)) {
        addWordToFontFamilies(node.data);
      }
      return ownerDocument.createTextNode(node.data);
    }
    if (ownerDocument && ownerWindow && isElementNode(node) && (isHTMLElementNode(node) || isSVGElementNode(node))) {
      const cloned2 = await cloneElement(node, context);
      if (context.isEnable("removeAbnormalAttributes")) {
        const names = cloned2.getAttributeNames();
        for (let len = names.length, i = 0; i < len; i++) {
          const name = names[i];
          if (!NORMAL_ATTRIBUTE_RE.test(name)) {
            cloned2.removeAttribute(name);
          }
        }
      }
      const style = context.currentNodeStyle = copyCssStyles(node, cloned2, isRoot, context);
      if (isRoot)
        applyCssStyleWithOptions(cloned2, context);
      let copyScrollbar = false;
      if (context.isEnable("copyScrollbar")) {
        const overflow = [
          style.get("overflow-x")?.[0],
          style.get("overflow-y")?.[0]
        ];
        copyScrollbar = overflow.includes("scroll") || (overflow.includes("auto") || overflow.includes("overlay")) && (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth);
      }
      const textTransform = style.get("text-transform")?.[0];
      const families = splitFontFamily(style.get("font-family")?.[0]);
      const addWordToFontFamilies2 = families ? (word) => {
        if (textTransform === "uppercase") {
          word = word.toUpperCase();
        } else if (textTransform === "lowercase") {
          word = word.toLowerCase();
        } else if (textTransform === "capitalize") {
          word = word[0].toUpperCase() + word.substring(1);
        }
        families.forEach((family) => {
          let fontFamily = fontFamilies.get(family);
          if (!fontFamily) {
            fontFamilies.set(family, fontFamily = /* @__PURE__ */ new Set());
          }
          word.split("").forEach((text) => fontFamily.add(text));
        });
      } : void 0;
      copyPseudoClass(
        node,
        cloned2,
        copyScrollbar,
        context,
        addWordToFontFamilies2
      );
      copyInputValue(node, cloned2);
      if (!isVideoElement(node)) {
        await cloneChildNodes(
          node,
          cloned2,
          context,
          addWordToFontFamilies2
        );
      }
      await onCloneEachNode?.(cloned2);
      return cloned2;
    }
    const cloned = node.cloneNode(false);
    await cloneChildNodes(node, cloned, context);
    await onCloneEachNode?.(cloned);
    return cloned;
  }
  function destroyContext(context) {
    context.ownerDocument = void 0;
    context.ownerWindow = void 0;
    context.svgStyleElement = void 0;
    context.svgDefsElement = void 0;
    context.svgStyles.clear();
    context.defaultComputedStyles.clear();
    if (context.sandbox) {
      try {
        context.sandbox.remove();
      } catch (err) {
        context.log.warn("Failed to destroyContext", err);
      }
      context.sandbox = void 0;
    }
    context.workers = [];
    context.fontFamilies.clear();
    context.fontCssTexts.clear();
    context.requests.clear();
    context.tasks = [];
    context.shadowRoots = [];
  }
  function baseFetch(options) {
    const { url, timeout, responseType, ...requestInit } = options;
    const controller = new AbortController();
    const timer = timeout ? setTimeout(() => controller.abort(), timeout) : void 0;
    return fetch(url, { signal: controller.signal, ...requestInit }).then((response) => {
      if (!response.ok) {
        throw new Error("Failed fetch, not 2xx response", { cause: response });
      }
      switch (responseType) {
        case "arrayBuffer":
          return response.arrayBuffer();
        case "dataUrl":
          return response.blob().then(blobToDataUrl);
        case "text":
        default:
          return response.text();
      }
    }).finally(() => clearTimeout(timer));
  }
  function contextFetch(context, options) {
    const { url: rawUrl, requestType = "text", responseType = "text", imageDom } = options;
    let url = rawUrl;
    const {
      timeout,
      acceptOfImage,
      requests,
      fetchFn,
      fetch: {
        requestInit,
        bypassingCache,
        placeholderImage
      },
      font,
      workers,
      fontFamilies
    } = context;
    if (requestType === "image" && (IN_SAFARI || IN_FIREFOX)) {
      context.drawImageCount++;
    }
    let request = requests.get(rawUrl);
    if (!request) {
      if (bypassingCache) {
        if (bypassingCache instanceof RegExp && bypassingCache.test(url)) {
          url += (/\?/.test(url) ? "&" : "?") + (/* @__PURE__ */ new Date()).getTime();
        }
      }
      const canFontMinify = requestType.startsWith("font") && font && font.minify;
      const fontTexts = /* @__PURE__ */ new Set();
      if (canFontMinify) {
        const families = requestType.split(";")[1].split(",");
        families.forEach((family) => {
          if (!fontFamilies.has(family))
            return;
          fontFamilies.get(family).forEach((text) => fontTexts.add(text));
        });
      }
      const needFontMinify = canFontMinify && fontTexts.size;
      const baseFetchOptions = {
        url,
        timeout,
        responseType: needFontMinify ? "arrayBuffer" : responseType,
        headers: requestType === "image" ? { accept: acceptOfImage } : void 0,
        ...requestInit
      };
      request = {
        type: requestType,
        resolve: void 0,
        reject: void 0,
        response: null
      };
      request.response = (async () => {
        if (fetchFn && requestType === "image") {
          const result = await fetchFn(rawUrl);
          if (result)
            return result;
        }
        if (!IN_SAFARI && rawUrl.startsWith("http") && workers.length) {
          return new Promise((resolve, reject) => {
            const worker = workers[requests.size & workers.length - 1];
            worker.postMessage({ rawUrl, ...baseFetchOptions });
            request.resolve = resolve;
            request.reject = reject;
          });
        }
        return baseFetch(baseFetchOptions);
      })().catch((error) => {
        requests.delete(rawUrl);
        if (requestType === "image" && placeholderImage) {
          context.log.warn("Failed to fetch image base64, trying to use placeholder image", url);
          return typeof placeholderImage === "string" ? placeholderImage : placeholderImage(imageDom);
        }
        throw error;
      });
      requests.set(rawUrl, request);
    }
    return request.response;
  }
  async function replaceCssUrlToDataUrl(cssText, baseUrl, context, isImage) {
    if (!hasCssUrl(cssText))
      return cssText;
    for (const [rawUrl, url] of parseCssUrls(cssText, baseUrl)) {
      try {
        const dataUrl = await contextFetch(
          context,
          {
            url,
            requestType: isImage ? "image" : "text",
            responseType: "dataUrl"
          }
        );
        cssText = cssText.replace(toRE(rawUrl), `$1${dataUrl}$3`);
      } catch (error) {
        context.log.warn("Failed to fetch css data url", rawUrl, error);
      }
    }
    return cssText;
  }
  function hasCssUrl(cssText) {
    return /url\((['"]?)([^'"]+?)\1\)/.test(cssText);
  }
  function parseCssUrls(cssText, baseUrl) {
    const result = [];
    cssText.replace(URL_RE, (raw, quotation, url) => {
      result.push([url, resolveUrl(url, baseUrl)]);
      return raw;
    });
    return result.filter(([url]) => !isDataUrl(url));
  }
  function toRE(url) {
    const escaped = url.replace(/([.*+?^${}()|\[\]\/\\])/g, "\\$1");
    return new RegExp(`(url\\(['"]?)(${escaped})(['"]?\\))`, "g");
  }
  function embedCssStyleImage(style, context) {
    return properties.map((property) => {
      const value = style.getPropertyValue(property);
      if (!value || value === "none") {
        return null;
      }
      if (IN_SAFARI || IN_FIREFOX) {
        context.drawImageCount++;
      }
      return replaceCssUrlToDataUrl(value, null, context, true).then((newValue) => {
        if (!newValue || value === newValue)
          return;
        style.setProperty(
          property,
          newValue,
          style.getPropertyPriority(property)
        );
      });
    }).filter(Boolean);
  }
  function embedImageElement(cloned, context) {
    if (isImageElement(cloned)) {
      const originalSrc = cloned.currentSrc || cloned.src;
      if (!isDataUrl(originalSrc)) {
        return [
          contextFetch(context, {
            url: originalSrc,
            imageDom: cloned,
            requestType: "image",
            responseType: "dataUrl"
          }).then((url) => {
            if (!url)
              return;
            cloned.srcset = "";
            cloned.dataset.originalSrc = originalSrc;
            cloned.src = url || "";
          })
        ];
      }
      if (IN_SAFARI || IN_FIREFOX) {
        context.drawImageCount++;
      }
    } else if (isSVGElementNode(cloned) && !isDataUrl(cloned.href.baseVal)) {
      const originalSrc = cloned.href.baseVal;
      return [
        contextFetch(context, {
          url: originalSrc,
          imageDom: cloned,
          requestType: "image",
          responseType: "dataUrl"
        }).then((url) => {
          if (!url)
            return;
          cloned.dataset.originalSrc = originalSrc;
          cloned.href.baseVal = url || "";
        })
      ];
    }
    return [];
  }
  function embedSvgUse(cloned, context) {
    const { ownerDocument, svgDefsElement } = context;
    const href = cloned.getAttribute("href") ?? cloned.getAttribute("xlink:href");
    if (!href)
      return [];
    const [svgUrl, id] = href.split("#");
    if (id) {
      const query = `#${id}`;
      const definition = context.shadowRoots.reduce(
        (res, root) => {
          return res ?? root.querySelector(`svg ${query}`);
        },
        ownerDocument?.querySelector(`svg ${query}`)
      );
      if (svgUrl) {
        cloned.setAttribute("href", query);
      }
      if (svgDefsElement?.querySelector(query))
        return [];
      if (definition) {
        svgDefsElement?.appendChild(definition.cloneNode(true));
        return [];
      } else if (svgUrl) {
        return [
          contextFetch(context, {
            url: svgUrl,
            responseType: "text"
          }).then((svgData) => {
            svgDefsElement?.insertAdjacentHTML("beforeend", svgData);
          })
        ];
      }
    }
    return [];
  }
  function embedNode(cloned, context) {
    const { tasks } = context;
    if (isElementNode(cloned)) {
      if (isImageElement(cloned) || isSVGImageElementNode(cloned)) {
        tasks.push(...embedImageElement(cloned, context));
      }
      if (isSVGUseElementNode(cloned)) {
        tasks.push(...embedSvgUse(cloned, context));
      }
    }
    if (isHTMLElementNode(cloned)) {
      tasks.push(...embedCssStyleImage(cloned.style, context));
    }
    cloned.childNodes.forEach((child) => {
      embedNode(child, context);
    });
  }
  async function embedWebFont(clone, context) {
    const {
      ownerDocument,
      svgStyleElement,
      fontFamilies,
      fontCssTexts,
      tasks,
      font
    } = context;
    if (!ownerDocument || !svgStyleElement || !fontFamilies.size) {
      return;
    }
    if (font && font.cssText) {
      const cssText = filterPreferredFormat(font.cssText, context);
      svgStyleElement.appendChild(ownerDocument.createTextNode(`${cssText}
`));
    } else {
      const styleSheets = Array.from(ownerDocument.styleSheets).filter((styleSheet) => {
        try {
          return "cssRules" in styleSheet && Boolean(styleSheet.cssRules.length);
        } catch (error) {
          context.log.warn(`Error while reading CSS rules from ${styleSheet.href}`, error);
          return false;
        }
      });
      const tempDoc = ownerDocument.implementation.createHTMLDocument("");
      const tempStyleEl = tempDoc.createElement("style");
      tempDoc.head.appendChild(tempStyleEl);
      const tempStyleSheet = tempStyleEl.sheet;
      await Promise.all(
        styleSheets.flatMap((styleSheet) => {
          return Array.from(styleSheet.cssRules).map(async (cssRule) => {
            if (isCSSImportRule(cssRule)) {
              const baseUrl = cssRule.href;
              let cssText = "";
              try {
                cssText = await contextFetch(context, {
                  url: baseUrl,
                  requestType: "text",
                  responseType: "text"
                });
              } catch (error) {
                context.log.warn(`Error fetch remote css import from ${baseUrl}`, error);
              }
              const replacedCssText = cssText.replace(
                URL_RE,
                (raw, quotation, url) => raw.replace(url, resolveUrl(url, baseUrl))
              );
              for (const rule of parseCss(replacedCssText)) {
                try {
                  tempStyleSheet.insertRule(rule, tempStyleSheet.cssRules.length);
                } catch (error) {
                  context.log.warn("Error inserting rule from remote css import", { rule, error });
                }
              }
            }
          });
        })
      );
      if (tempStyleSheet.cssRules.length)
        styleSheets.push(tempStyleSheet);
      const cssRules = [];
      styleSheets.forEach((sheet) => {
        unwrapCssLayers(sheet.cssRules, cssRules);
      });
      cssRules.filter((cssRule) => isCssFontFaceRule(cssRule) && hasCssUrl(cssRule.style.getPropertyValue("src")) && splitFontFamily(cssRule.style.getPropertyValue("font-family"))?.some((val) => fontFamilies.has(val))).forEach((value) => {
        const rule = value;
        const cssText = fontCssTexts.get(rule.cssText);
        if (cssText) {
          svgStyleElement.appendChild(ownerDocument.createTextNode(`${cssText}
`));
        } else {
          tasks.push(
            replaceCssUrlToDataUrl(
              rule.cssText,
              rule.parentStyleSheet ? rule.parentStyleSheet.href : null,
              context
            ).then((cssText2) => {
              cssText2 = filterPreferredFormat(cssText2, context);
              fontCssTexts.set(rule.cssText, cssText2);
              svgStyleElement.appendChild(ownerDocument.createTextNode(`${cssText2}
`));
            })
          );
        }
      });
    }
  }
  function parseCss(source) {
    if (source == null)
      return [];
    const result = [];
    let cssText = source.replace(COMMENTS_RE, "");
    while (true) {
      const matches = KEYFRAMES_RE.exec(cssText);
      if (!matches)
        break;
      result.push(matches[0]);
    }
    cssText = cssText.replace(KEYFRAMES_RE, "");
    const IMPORT_RE = /@import[\s\S]*?url\([^)]*\)[\s\S]*?;/gi;
    const UNIFIED_RE = new RegExp(
      // eslint-disable-next-line
      "((\\s*?(?:\\/\\*[\\s\\S]*?\\*\\/)?\\s*?@media[\\s\\S]*?){([\\s\\S]*?)}\\s*?})|(([\\s\\S]*?){([\\s\\S]*?)})",
      "gi"
    );
    while (true) {
      let matches = IMPORT_RE.exec(cssText);
      if (!matches) {
        matches = UNIFIED_RE.exec(cssText);
        if (!matches) {
          break;
        } else {
          IMPORT_RE.lastIndex = UNIFIED_RE.lastIndex;
        }
      } else {
        UNIFIED_RE.lastIndex = IMPORT_RE.lastIndex;
      }
      result.push(matches[0]);
    }
    return result;
  }
  function filterPreferredFormat(str, context) {
    const { font } = context;
    const preferredFormat = font ? font?.preferredFormat : void 0;
    return preferredFormat ? str.replace(FONT_SRC_RE, (match) => {
      while (true) {
        const [src, , format] = URL_WITH_FORMAT_RE.exec(match) || [];
        if (!format)
          return "";
        if (format === preferredFormat)
          return `src: ${src};`;
      }
    }) : str;
  }
  function unwrapCssLayers(rules, out = []) {
    for (const rule of Array.from(rules)) {
      if (isLayerBlockRule(rule)) {
        out.push(...unwrapCssLayers(rule.cssRules));
      } else if ("cssRules" in rule) {
        unwrapCssLayers(rule.cssRules, out);
      } else {
        out.push(rule);
      }
    }
    return out;
  }
  function svgHasExternalResources(svg) {
    return SVG_EXTERNAL_RESOURCE_REGEX.test(svg.innerHTML);
  }
  async function domToForeignObjectSvg(node, options) {
    const context = await orCreateContext(node, options);
    if (isElementNode(context.node) && isSVGElementNode(context.node) && !svgHasExternalResources(context.node))
      return context.node;
    const {
      ownerDocument,
      log,
      tasks,
      svgStyleElement,
      svgDefsElement,
      svgStyles,
      font,
      progress,
      autoDestruct,
      onCloneNode,
      onEmbedNode,
      onCreateForeignObjectSvg
    } = context;
    log.time("clone node");
    const clone = await cloneNode(context.node, context, true);
    if (svgStyleElement && ownerDocument) {
      let allCssText = "";
      svgStyles.forEach((klasses, cssText) => {
        allCssText += `${klasses.join(",\n")} {
  ${cssText}
}
`;
      });
      svgStyleElement.appendChild(ownerDocument.createTextNode(allCssText));
    }
    log.timeEnd("clone node");
    await onCloneNode?.(clone);
    if (font !== false && isElementNode(clone)) {
      log.time("embed web font");
      await embedWebFont(clone, context);
      log.timeEnd("embed web font");
    }
    log.time("embed node");
    embedNode(clone, context);
    const count = tasks.length;
    let current = 0;
    const runTask = async () => {
      while (true) {
        const task = tasks.pop();
        if (!task)
          break;
        try {
          await task;
        } catch (error) {
          context.log.warn("Failed to run task", error);
        }
        progress?.(++current, count);
      }
    };
    progress?.(current, count);
    await Promise.all([...Array.from({ length: 4 })].map(runTask));
    log.timeEnd("embed node");
    await onEmbedNode?.(clone);
    const svg = createForeignObjectSvg(clone, context);
    svgDefsElement && svg.insertBefore(svgDefsElement, svg.children[0]);
    svgStyleElement && svg.insertBefore(svgStyleElement, svg.children[0]);
    autoDestruct && destroyContext(context);
    await onCreateForeignObjectSvg?.(svg);
    return svg;
  }
  function createForeignObjectSvg(clone, context) {
    const { width, height } = context;
    const svg = createSvg(width, height, clone.ownerDocument);
    const foreignObject = svg.ownerDocument.createElementNS(svg.namespaceURI, "foreignObject");
    foreignObject.setAttributeNS(null, "x", "0%");
    foreignObject.setAttributeNS(null, "y", "0%");
    foreignObject.setAttributeNS(null, "width", "100%");
    foreignObject.setAttributeNS(null, "height", "100%");
    foreignObject.append(clone);
    svg.appendChild(foreignObject);
    return svg;
  }
  async function domToCanvas(node, options) {
    const context = await orCreateContext(node, options);
    const svg = await domToForeignObjectSvg(context);
    const dataUrl = svgToDataUrl(svg, context.isEnable("removeControlCharacter"));
    if (!context.autoDestruct) {
      context.svgStyleElement = createStyleElement(context.ownerDocument);
      context.svgDefsElement = context.ownerDocument?.createElementNS(XMLNS, "defs");
      context.svgStyles.clear();
    }
    const image = createImage(dataUrl, svg.ownerDocument);
    return await imageToCanvas(image, context);
  }
  async function domToBlob(node, options) {
    const context = await orCreateContext(node, options);
    const { log, type, quality, dpi } = context;
    const canvas = await domToCanvas(context);
    log.time("canvas to blob");
    const blob = await canvasToBlob(canvas, type, quality);
    if (["image/png", "image/jpeg"].includes(type) && dpi) {
      const arrayBuffer = await blobToArrayBuffer(blob.slice(0, 33));
      let uint8Array = new Uint8Array(arrayBuffer);
      if (type === "image/png") {
        uint8Array = changePngDpi(uint8Array, dpi);
      } else if (type === "image/jpeg") {
        uint8Array = changeJpegDpi(uint8Array, dpi);
      }
      log.timeEnd("canvas to blob");
      return new Blob([uint8Array, blob.slice(33)], { type });
    }
    log.timeEnd("canvas to blob");
    return blob;
  }
  async function domToDataUrl(node, options) {
    const context = await orCreateContext(node, options);
    const { log, quality, type, dpi } = context;
    const canvas = await domToCanvas(context);
    log.time("canvas to data url");
    let dataUrl = canvas.toDataURL(type, quality);
    if (["image/png", "image/jpeg"].includes(type) && dpi && SUPPORT_ATOB && SUPPORT_BTOA) {
      const [format, body] = dataUrl.split(",");
      let headerLength = 0;
      let overwritepHYs = false;
      if (type === "image/png") {
        const b64Index = detectPhysChunkFromDataUrl(body);
        if (b64Index >= 0) {
          headerLength = Math.ceil((b64Index + 28) / 3) * 4;
          overwritepHYs = true;
        } else {
          headerLength = 33 / 3 * 4;
        }
      } else if (type === "image/jpeg") {
        headerLength = 18 / 3 * 4;
      }
      const stringHeader = body.substring(0, headerLength);
      const restOfData = body.substring(headerLength);
      const headerBytes = window.atob(stringHeader);
      const uint8Array = new Uint8Array(headerBytes.length);
      for (let i = 0; i < uint8Array.length; i++) {
        uint8Array[i] = headerBytes.charCodeAt(i);
      }
      const finalArray = type === "image/png" ? changePngDpi(uint8Array, dpi, overwritepHYs) : changeJpegDpi(uint8Array, dpi);
      const base64Header = window.btoa(String.fromCharCode(...finalArray));
      dataUrl = [format, ",", base64Header, restOfData].join("");
    }
    log.timeEnd("canvas to data url");
    return dataUrl;
  }
  async function domToSvg(node, options) {
    const context = await orCreateContext(node, options);
    const { width, height, ownerDocument } = context;
    const dataUrl = await domToDataUrl(context);
    const svg = createSvg(width, height, ownerDocument);
    const svgImage = svg.ownerDocument.createElementNS(svg.namespaceURI, "image");
    svgImage.setAttributeNS(null, "href", dataUrl);
    svgImage.setAttributeNS(null, "height", "100%");
    svgImage.setAttributeNS(null, "width", "100%");
    svg.appendChild(svgImage);
    return svgToDataUrl(svg, context.isEnable("removeControlCharacter"));
  }
  async function domToImage(node, options) {
    const context = await orCreateContext(node, options);
    const { ownerDocument, width, height, scale, type } = context;
    const url = type === "image/svg+xml" ? await domToSvg(context) : await domToDataUrl(context);
    const image = createImage(url, ownerDocument);
    image.width = Math.floor(width * scale);
    image.height = Math.floor(height * scale);
    image.style.width = `${width}px`;
    image.style.height = `${height}px`;
    return image;
  }
  async function domToJpeg(node, options) {
    return domToDataUrl(
      await orCreateContext(node, { ...options, type: "image/jpeg" })
    );
  }
  async function domToPixel(node, options) {
    const context = await orCreateContext(node, options);
    const canvas = await domToCanvas(context);
    return canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
  }
  async function domToPng(node, options) {
    return domToDataUrl(
      await orCreateContext(node, { ...options, type: "image/png" })
    );
  }
  async function domToWebp(node, options) {
    return domToDataUrl(
      await orCreateContext(node, { ...options, type: "image/webp" })
    );
  }
  var _P, _H, _Y, _S, pngDataTable, b64PhysSignature1, b64PhysSignature2, b64PhysSignature3, PREFIX, IN_BROWSER, SUPPORT_WEB_WORKER, SUPPORT_ATOB, SUPPORT_BTOA, USER_AGENT, IN_CHROME, IN_SAFARI, IN_FIREFOX, isContext, isCssFontFaceRule, isCSSImportRule, isLayerBlockRule, isElementNode, isSVGElementNode, isSVGImageElementNode, isSVGUseElementNode, isHTMLElementNode, isCommentNode, isTextNode, isImageElement, isVideoElement, isCanvasElement, isTextareaElement, isInputElement, isStyleElement, isScriptElement, isSelectElement, isSlotElement, isIFrameElement, consoleWarn, isDataUrl, XMLNS, blobToDataUrl, blobToArrayBuffer, uuid, uid, ignoredStyles, includedAttributes, pseudoClasses, scrollbarPseudoClasses, excludeParentNodes, NORMAL_ATTRIBUTE_RE, URL_RE, properties, COMMENTS_RE, KEYFRAMES_RE, URL_WITH_FORMAT_RE, FONT_SRC_RE, SVG_EXTERNAL_RESOURCE_REGEX;
  var init_modern_screenshot = __esm({
    "packages/hub-sdk/src/third_party/modern-screenshot.js"() {
      "use strict";
      _P = "p".charCodeAt(0);
      _H = "H".charCodeAt(0);
      _Y = "Y".charCodeAt(0);
      _S = "s".charCodeAt(0);
      b64PhysSignature1 = "AAlwSFlz";
      b64PhysSignature2 = "AAAJcEhZ";
      b64PhysSignature3 = "AAAACXBI";
      PREFIX = "[modern-screenshot]";
      IN_BROWSER = typeof window !== "undefined";
      SUPPORT_WEB_WORKER = IN_BROWSER && "Worker" in window;
      SUPPORT_ATOB = IN_BROWSER && "atob" in window;
      SUPPORT_BTOA = IN_BROWSER && "btoa" in window;
      USER_AGENT = IN_BROWSER ? window.navigator?.userAgent : "";
      IN_CHROME = USER_AGENT.includes("Chrome");
      IN_SAFARI = USER_AGENT.includes("AppleWebKit") && !IN_CHROME;
      IN_FIREFOX = USER_AGENT.includes("Firefox");
      isContext = (value) => value && "__CONTEXT__" in value;
      isCssFontFaceRule = (rule) => rule.constructor.name === "CSSFontFaceRule";
      isCSSImportRule = (rule) => rule.constructor.name === "CSSImportRule";
      isLayerBlockRule = (rule) => rule.constructor.name === "CSSLayerBlockRule";
      isElementNode = (node) => node.nodeType === 1;
      isSVGElementNode = (node) => typeof node.className === "object";
      isSVGImageElementNode = (node) => node.tagName === "image";
      isSVGUseElementNode = (node) => node.tagName === "use";
      isHTMLElementNode = (node) => isElementNode(node) && typeof node.style !== "undefined" && !isSVGElementNode(node);
      isCommentNode = (node) => node.nodeType === 8;
      isTextNode = (node) => node.nodeType === 3;
      isImageElement = (node) => node.tagName === "IMG";
      isVideoElement = (node) => node.tagName === "VIDEO";
      isCanvasElement = (node) => node.tagName === "CANVAS";
      isTextareaElement = (node) => node.tagName === "TEXTAREA";
      isInputElement = (node) => node.tagName === "INPUT";
      isStyleElement = (node) => node.tagName === "STYLE";
      isScriptElement = (node) => node.tagName === "SCRIPT";
      isSelectElement = (node) => node.tagName === "SELECT";
      isSlotElement = (node) => node.tagName === "SLOT";
      isIFrameElement = (node) => node.tagName === "IFRAME";
      consoleWarn = (...args) => console.warn(PREFIX, ...args);
      isDataUrl = (url) => url.startsWith("data:");
      XMLNS = "http://www.w3.org/2000/svg";
      blobToDataUrl = (blob) => readBlob(blob, "dataUrl");
      blobToArrayBuffer = (blob) => readBlob(blob, "arrayBuffer");
      uuid = /* @__PURE__ */ (function uuid2() {
        let counter = 0;
        const random = () => `0000${(Math.random() * 36 ** 4 << 0).toString(36)}`.slice(-4);
        return () => {
          counter += 1;
          return `u${random()}${counter}`;
        };
      })();
      uid = 0;
      ignoredStyles = [
        "width",
        "height",
        "-webkit-text-fill-color"
      ];
      includedAttributes = [
        "stroke",
        "fill"
      ];
      pseudoClasses = [
        "::before",
        "::after"
        // '::placeholder', TODO
      ];
      scrollbarPseudoClasses = [
        "::-webkit-scrollbar",
        "::-webkit-scrollbar-button",
        // '::-webkit-scrollbar:horizontal', TODO
        "::-webkit-scrollbar-thumb",
        "::-webkit-scrollbar-track",
        "::-webkit-scrollbar-track-piece",
        // '::-webkit-scrollbar:vertical', TODO
        "::-webkit-scrollbar-corner",
        "::-webkit-resizer"
      ];
      excludeParentNodes = /* @__PURE__ */ new Set([
        "symbol"
        // test/fixtures/svg.symbol.html
      ]);
      NORMAL_ATTRIBUTE_RE = /^[\w-:]+$/;
      URL_RE = /url\((['"]?)([^'"]+?)\1\)/g;
      properties = [
        "background-image",
        "border-image-source",
        "-webkit-border-image",
        "-webkit-mask-image",
        "list-style-image"
      ];
      COMMENTS_RE = /(\/\*[\s\S]*?\*\/)/g;
      KEYFRAMES_RE = /((@.*?keyframes [\s\S]*?){([\s\S]*?}\s*?)})/gi;
      URL_WITH_FORMAT_RE = /url\([^)]+\)\s*format\((["']?)([^"']+)\1\)/g;
      FONT_SRC_RE = /src:\s*(?:url\([^)]+\)\s*format\([^)]+\)[,;]\s*)+/g;
      SVG_EXTERNAL_RESOURCE_REGEX = /\bx?link:?href\s*=\s*["'](?!data:)[^"']+["']/i;
    }
  });

  // packages/hub-sdk/src/index.ts
  var index_exports = {};
  __export(index_exports, {
    BOARD_IDS: () => BOARD_IDS,
    BoardId: () => BoardId2,
    CHAT_COLORS: () => CHAT_COLORS,
    CHAT_EFFECTS: () => CHAT_EFFECTS,
    CHAT_RATE: () => CHAT_RATE,
    CHAT_RAW_MAX_BYTES: () => CHAT_RAW_MAX_BYTES,
    CHAT_RULE_FIXTURES: () => CHAT_RULE_FIXTURES,
    CHAT_TEXT_MAX: () => CHAT_TEXT_MAX,
    DEFAULT_REQUEST_TIMEOUT_MS: () => DEFAULT_REQUEST_TIMEOUT_MS,
    DEVICE_ID_KEY: () => DEVICE_ID_KEY,
    EMPTY_SAVE: () => EMPTY_SAVE,
    FEEDBACK_CATEGORIES: () => FEEDBACK_CATEGORIES,
    FEEDBACK_IMAGE_MAX: () => FEEDBACK_IMAGE_MAX,
    FEEDBACK_META_MAX: () => FEEDBACK_META_MAX,
    FEEDBACK_NOTE_MAX: () => FEEDBACK_NOTE_MAX,
    FOUR_LIGHTS_RELIC_IDS: () => FOUR_LIGHTS_RELIC_IDS,
    GAME_IDS: () => GAME_IDS,
    HUB_OUTBOX_DB: () => HUB_OUTBOX_DB,
    HUB_OUTBOX_DB_SCOPED: () => HUB_OUTBOX_DB_SCOPED,
    HubEvent: () => HubEvent,
    HubSdkError: () => HubSdkError,
    IMPORT_TEXT: () => IMPORT_TEXT,
    ITEM_TEXT: () => ITEM_TEXT,
    LOCAL_NAKAMA: () => LOCAL_NAKAMA,
    MOCK_TICKET_EARN_CAP: () => MOCK_TICKET_EARN_CAP,
    MOCK_TICKET_KEY: () => MOCK_TICKET_KEY,
    MOCK_TICKET_TTL_SECONDS: () => MOCK_TICKET_TTL_SECONDS,
    NOBU_TRIAL_CEIL_MS: () => NOBU_TRIAL_CEIL_MS,
    NOBU_TRIAL_FLOOR_MS: () => NOBU_TRIAL_FLOOR_MS,
    RELIC_BY_GAME: () => RELIC_BY_GAME,
    RELIC_IDS: () => RELIC_IDS,
    SAVE_MAX_BYTES: () => SAVE_MAX_BYTES,
    SESSION_ENDED_TEXT: () => SESSION_ENDED_TEXT,
    TICKETS_PER_VERSE: () => TICKETS_PER_VERSE,
    VERSE_DAILY_CAP: () => VERSE_DAILY_CAP,
    announceEarned: () => announceEarned,
    beginHubVisit: () => beginHubVisit,
    canonicalGameId: () => canonicalGameId,
    chatRuleOutcome: () => chatRuleOutcome,
    conflictSave: () => conflictSave,
    createHubSdk: () => createHubSdk,
    createMockRealtimeServer: () => createMockRealtimeServer,
    createNakamaClient: () => createNakamaClient,
    createProgressStore: () => createProgressStore,
    createRealtime: () => createRealtime,
    createSocial: () => createSocial,
    earnedText: () => earnedText,
    encodeSave: () => encodeSave,
    equipText: () => equipText,
    errorCodeFromMessage: () => errorCodeFromMessage,
    feedbackTransportFromSdk: () => feedbackTransportFromSdk,
    fitFeedbackMeta: () => fitFeedbackMeta,
    getOrCreateDeviceId: () => getOrCreateDeviceId,
    hubVisitStarting: () => hubVisitStarting,
    installFeedback: () => installFeedback,
    installHubSdk: () => installHubSdk,
    isBoardId: () => isBoardId,
    isGameId: () => isGameId,
    isMissing: () => isMissing,
    isRelicId: () => isRelicId,
    memoryKeyValue: () => memoryKeyValue,
    mintMockTicket: () => mintMockTicket,
    mockLabelMatches: () => mockLabelMatches,
    normalizeChatText: () => normalizeChatText,
    readLook: () => readLook,
    readSaveResult: () => readSaveResult,
    readTicketParam: () => readTicketParam,
    realtimeFromSdk: () => realtimeFromSdk,
    relicForEvent: () => relicForEvent,
    reportGoal: () => reportGoal,
    rewardWaits: () => rewardWaits,
    runPartyArrival: () => runPartyArrival,
    socialFromSdk: () => socialFromSdk,
    stripTicketParam: () => stripTicketParam,
    takeChatToken: () => takeChatToken,
    tokenExpiryMs: () => tokenExpiryMs,
    usableHere: () => usableHere,
    userIdFromToken: () => userIdFromToken,
    validateChatContent: () => validateChatContent,
    verifyMockTicket: () => verifyMockTicket,
    waitingText: () => waitingText
  });

  // packages/hub-sdk/src/registry.gen.ts
  var GAME_IDS = [
    "hpos10i",
    "nobu",
    "peoples-bitcoin",
    "sproto",
    "sproto-fighter",
    "sproto-arcade",
    "sproto-coop-battle",
    "sproto-open-world",
    "sproto-racer"
  ];
  var GAME_RELICS = {
    "hpos10i": "hpos10i_core",
    "nobu": "cones_tip",
    "peoples-bitcoin": "genesis_shard",
    "sproto": "tinubu_crown",
    "sproto-fighter": "tidebreaker_belt",
    "sproto-arcade": "breakwater_coin",
    "sproto-coop-battle": "marina_anchor"
  };
  var BoardId = {
    Hpos10iActTime: "hpos10i_act_time",
    NobuTrialTime: "nobu_trial_time",
    PbTotalXp: "pb_total_xp",
    SprotoWins: "sproto_wins",
    Meta: "meta"
  };
  var BOARD_ORDER = {
    hpos10i_act_time: "asc",
    nobu_trial_time: "asc",
    pb_total_xp: "desc",
    sproto_wins: "incr",
    meta: "desc"
  };

  // packages/hub-sdk/src/types.ts
  var RELIC_IDS = [
    "hpos10i_core",
    "genesis_shard",
    "cones_tip",
    "tinubu_crown",
    "tidebreaker_belt",
    "breakwater_coin",
    "marina_anchor",
    "dragon_scale"
  ];
  var FOUR_LIGHTS_RELIC_IDS = ["hpos10i_core", "genesis_shard", "cones_tip", "tinubu_crown"];
  var RELIC_BY_GAME = GAME_RELICS;
  var BoardId2 = BoardId;
  var BOARD_IDS = Object.values(BoardId2);
  var TICKETS_PER_VERSE = 10;
  var VERSE_DAILY_CAP = 50;
  var MOCK_TICKET_EARN_CAP = 1e3;
  var MOCK_TICKET_TTL_SECONDS = 60;
  var SAVE_MAX_BYTES = 16384;
  var HPOS_ACT_TIME = { zone: "z1_retro_rush_hills", act: 1, least: 23, most: 1800 };
  var NOBU_TRIAL_FLOOR_MS = {
    "1": 15e3,
    "2": 15e3,
    "3": 12e3,
    "1v2": 25700,
    "2v2": 26e3,
    "3v2": 20600,
    "4": 24e3,
    "6": 3e4,
    "5": 21e3
  };
  var NOBU_TRIAL_CEIL_MS = 18e5;
  function isGameId(value) {
    return GAME_IDS.includes(value);
  }
  function canonicalGameId(value) {
    return isGameId(value) ? value : null;
  }
  function isRelicId(value) {
    return RELIC_IDS.includes(value);
  }
  function isBoardId(value) {
    return BOARD_IDS.includes(value);
  }

  // packages/hub-sdk/src/earnRules.ts
  var MOCK_EARN_RULES = {
    hpos10i: { level_end: 20 },
    nobu: { level_end: 20 },
    sproto: { win: 0, duel_win: 0 },
    "sproto-fighter": { fighter_win: 0 },
    "sproto-arcade": { arcade_clear: 20 }
  };
  var SERVER_ONLY_GAME = "peoples-bitcoin";
  var MOCK_SESSION_CAP = 200;

  // packages/hub-sdk/src/events.ts
  var HubEvent = {
    Ready: "ready",
    GameBeaten: "game_beaten",
    Hpos10iLevelComplete: "hpos10i.level_complete",
    Hpos10iBossDefeated: "hpos10i.boss_defeated",
    PbQuestComplete: "pb.quest_complete",
    NobuBossDefeated: "nobu.boss_defeated",
    SprotoBossDefeated: "sproto.boss_defeated",
    FighterStoryLevelComplete: "fighter.story_level_complete",
    ArcadeBossDefeated: "arcade.boss_defeated",
    CoopStageClear: "coop.stage_clear"
  };
  function record(data) {
    return data;
  }
  function relicForEvent(game, eventId, data) {
    const payload = record(data);
    const own = RELIC_BY_GAME[game];
    if (eventId === HubEvent.Ready || eventId === HubEvent.GameBeaten) return void 0;
    if (eventId === HubEvent.Hpos10iLevelComplete && game === "hpos10i") {
      if (payload.zone === "z1_retro_rush_hills" && payload.act === 1) return own;
      return void 0;
    }
    if (eventId === HubEvent.PbQuestComplete && game === SERVER_ONLY_GAME) {
      if (payload.questId === "quest_tutorial") return own;
      return void 0;
    }
    if (eventId === HubEvent.NobuBossDefeated && game === "nobu") {
      if (payload.boss === "cone") return own;
      return void 0;
    }
    if (eventId === HubEvent.SprotoBossDefeated && game === "sproto") {
      if (payload.boss === "tinubu") return own;
      return void 0;
    }
    if (eventId === HubEvent.FighterStoryLevelComplete && game === "sproto-fighter") {
      if (payload.world === 1) return own;
      return void 0;
    }
    if (eventId === HubEvent.ArcadeBossDefeated && game === "sproto-arcade") {
      if (payload.boss === "bront") return own;
      return void 0;
    }
    if (eventId === HubEvent.CoopStageClear && game === "sproto-coop-battle") {
      if (payload.stage === 1) return own;
      return void 0;
    }
    return void 0;
  }

  // packages/hub-sdk/src/errors.ts
  var RETRYABLE_CODES = /* @__PURE__ */ new Set(["timeout", "rate_limited", "too_soon", "maintenance"]);
  var HubSdkError = class extends Error {
    code;
    status;
    capLeft;
    sessionCapLeft;
    dailyCapLeft;
    details;
    constructor(code, message, status, capLeft, sessionCapLeft, dailyCapLeft, details) {
      super(message);
      this.name = "HubSdkError";
      this.code = code;
      this.status = status;
      this.capLeft = capLeft;
      this.sessionCapLeft = sessionCapLeft ?? (code === "session_ticket_cap" ? capLeft : void 0);
      this.dailyCapLeft = dailyCapLeft ?? (code === "daily_ticket_cap" ? capLeft : void 0);
      if (details && Object.keys(details).length) this.details = details;
    }
    get retryable() {
      if (RETRYABLE_CODES.has(this.code)) return true;
      const status = this.status;
      return status === 408 || status === 429 || status !== void 0 && status >= 500;
    }
    get retryAt() {
      const raw = this.details?.retryAt;
      const value = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
      if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return void 0;
      return value < 1e12 ? value * 1e3 : value;
    }
  };
  function errorDetails(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) return void 0;
    const out = {};
    for (const [key, value] of Object.entries(body)) {
      if (key === "error" || key === "message") continue;
      out[key] = value;
    }
    return Object.keys(out).length ? out : void 0;
  }
  function bodyStatus(body) {
    if (body.error !== "rpc_failed") return void 0;
    const status = body.status;
    return typeof status === "number" && Number.isInteger(status) && status >= 400 && status <= 599 ? status : void 0;
  }
  function timeoutError(what, ms) {
    return new HubSdkError("timeout", `${what} timed out after ${ms} ms`, void 0, void 0, void 0, void 0, { timeoutMs: ms });
  }

  // packages/hub-sdk/src/save.ts
  var EMPTY_SAVE = Object.freeze({ data: null, updatedAt: 0 });
  function encodeSave(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new HubSdkError("bad_save", "A save must be a JSON object");
    }
    let text;
    try {
      text = JSON.stringify(data);
    } catch {
      throw new HubSdkError("bad_save", "A save must be JSON");
    }
    if (new TextEncoder().encode(text).length > SAVE_MAX_BYTES) {
      throw new HubSdkError("save_too_large", `A save is at most ${SAVE_MAX_BYTES} bytes`);
    }
    return text;
  }
  function readSaveResult(body) {
    const raw = body ?? {};
    const data = raw.data && typeof raw.data === "object" && !Array.isArray(raw.data) ? raw.data : null;
    const updatedAt = typeof raw.updatedAt === "number" && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0;
    const result = { data, updatedAt: data ? updatedAt : 0 };
    if (data && typeof raw.version === "string" && raw.version) result.version = raw.version;
    return result;
  }
  function conflictSave(error) {
    if (!(error instanceof HubSdkError) || error.code !== "save_conflict" || !error.details) return null;
    return readSaveResult(error.details);
  }

  // packages/hub-sdk/src/storage.ts
  var DEVICE_ID_KEY = "hub:deviceId";
  function memoryKeyValue() {
    const map = /* @__PURE__ */ new Map();
    return {
      getItem: (key) => map.has(key) ? map.get(key) : null,
      setItem: (key, value) => {
        map.set(key, value);
      },
      removeItem: (key) => {
        map.delete(key);
      }
    };
  }
  var fallbackStores = {};
  function fallbackStore(kind) {
    let store = fallbackStores[kind];
    if (!store) {
      store = memoryKeyValue();
      fallbackStores[kind] = store;
    }
    return store;
  }
  function isPageOnly(store) {
    return store === fallbackStores.local || store === fallbackStores.session;
  }
  function browserKeyValue(kind) {
    if (typeof window === "undefined") return fallbackStore(kind);
    try {
      const store = kind === "local" ? window.localStorage : window.sessionStorage;
      const probe = "hub:storage-probe";
      store.setItem(probe, "1");
      store.removeItem(probe);
      return store;
    } catch {
      return fallbackStore(kind);
    }
  }
  var unsavedIds = /* @__PURE__ */ new WeakMap();
  function getOrCreateDeviceId(storage = browserKeyValue("local")) {
    let existing = null;
    try {
      existing = storage.getItem(DEVICE_ID_KEY);
    } catch {
      existing = null;
    }
    if (existing) return existing;
    const held = unsavedIds.get(storage);
    if (held) return held;
    const id = crypto.randomUUID();
    try {
      storage.setItem(DEVICE_ID_KEY, id);
      if (storage.getItem(DEVICE_ID_KEY) !== id) unsavedIds.set(storage, id);
    } catch {
      unsavedIds.set(storage, id);
    }
    return id;
  }
  function readNumber(storage, key) {
    const raw = storage.getItem(key);
    if (!raw) return 0;
    const value = Number(raw);
    return Number.isFinite(value) ? value : 0;
  }
  function writeNumber(storage, key, value) {
    storage.setItem(key, String(value));
  }

  // packages/hub-sdk/src/ticket.ts
  var MOCK_TICKET_KEY = "metaverse-hub-m0-mock-ticket-key";
  var ISSUER = "hub-mock";
  function bytesToBase64Url(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i] ?? 0);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }
  function base64UrlToBytes(value) {
    const pad = value.length % 4 === 0 ? "" : "=".repeat(4 - value.length % 4);
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/") + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  async function hmac(payload) {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(MOCK_TICKET_KEY),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
    return bytesToBase64Url(new Uint8Array(sig));
  }
  async function mintMockTicket(options) {
    const now = options.now ?? Date.now();
    const claims = {
      jti: options.jti ?? crypto.randomUUID(),
      game: options.game,
      ranked: options.ranked ?? false,
      iat: Math.floor(now / 1e3),
      exp: Math.floor(now / 1e3) + (options.ttlSeconds ?? MOCK_TICKET_TTL_SECONDS),
      iss: ISSUER,
      playerId: options.playerId
    };
    const payload = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(claims)));
    const sig = await hmac(payload);
    return `${payload}.${sig}`;
  }
  async function verifyMockTicket(token) {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const payload = parts[0];
    const sig = parts[1];
    if (!payload || !sig) return null;
    const expected = await hmac(payload);
    if (expected !== sig) return null;
    try {
      const json = new TextDecoder().decode(base64UrlToBytes(payload));
      const claims = JSON.parse(json);
      if (claims.iss !== ISSUER) return null;
      if (typeof claims.jti !== "string" || typeof claims.playerId !== "string") return null;
      if (typeof claims.game !== "string" || !isGameId(claims.game)) return null;
      if (typeof claims.exp !== "number" || typeof claims.iat !== "number") return null;
      if (typeof claims.ranked !== "boolean") return null;
      return claims;
    } catch {
      return null;
    }
  }
  function readHashParam(hash, key) {
    return new URLSearchParams(hash.replace(/^#/, "")).get(key);
  }
  function dropHashParams(hash, keys) {
    const named = (part, before) => keys.some((key) => readHashParam(before + part, key) !== null);
    const rest = hash.replace(/^#/, "").split("&").filter((part) => part !== "" && !named(part, "#&"));
    let first = 0;
    while (first < rest.length && named(rest[first], "#")) first += 1;
    return first < rest.length ? `#${rest.slice(first).join("&")}` : "";
  }
  function readTicketParam(hash) {
    return readHashParam(hash, "t");
  }
  function withTicketParam(hash, ticket) {
    const rest = dropHashParams(hash, ["t"]).slice(1);
    return `#${rest ? `${rest}&` : ""}t=${encodeURIComponent(ticket)}`;
  }
  function stripTicketParam(hash) {
    return dropHashParams(hash, ["t"]);
  }

  // packages/hub-sdk/src/progress.ts
  var MAX_RETRY_MS = 12e4;
  function stable(value) {
    return JSON.stringify(
      value,
      (_key, v) => v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : v
    );
  }
  function isFinal(error) {
    return error instanceof HubSdkError && (error.code === "bad_save" || error.code === "save_too_large" || error.code === "session_closed");
  }
  function stillArriving(error) {
    return error instanceof HubSdkError && error.details?.arriving === true;
  }
  var ARRIVING_MS = 100;
  var CONFLICT_RETRIES = 3;
  function createProgressStore(options) {
    const { key, model } = options;
    const storage = options.storage === void 0 ? browserKeyValue("local") : options.storage;
    const pushDelay = options.pushDelayMs ?? 1500;
    const retryBase = options.retryDelayMs ?? 5e3;
    const toCloud = (value2) => model.toCloud ? model.toCloud(value2) : value2;
    const fromCloud = (data) => model.normalize(model.fromCloud ? model.fromCloud(data) : data);
    let owner = { kind: "device" };
    let status = "local";
    let persistent = !!storage;
    let cloud = null;
    let pushTimer = null;
    let retryTimer = null;
    let retryMs = retryBase;
    let pushing = null;
    let epoch = 0;
    let awaited = false;
    let revision = 0;
    let cloudVersion;
    let keepaliveBody = null;
    let offBeforeExit = null;
    const heldDirty = /* @__PURE__ */ new Set();
    const listeners2 = /* @__PURE__ */ new Set();
    const slotKey = (o) => o.kind === "device" ? key : o.kind === "account" ? `${key}@${o.playerId}` : null;
    const dirtyKey = (o) => o.kind === "account" ? `${key}@${o.playerId}:unsynced` : null;
    function readRaw(k) {
      if (!storage) return null;
      let raw;
      try {
        raw = storage.getItem(k);
      } catch {
        persistent = false;
        return null;
      }
      try {
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    }
    function readSlot(o) {
      const k = slotKey(o);
      let value2 = model.normalize(k ? readRaw(k) : null);
      if (o.kind === "device" && storage && options.readLegacy) {
        try {
          value2 = model.merge(value2, model.normalize(options.readLegacy(storage)));
        } catch {
        }
      }
      return value2;
    }
    function writeSlot(o, value2) {
      const k = slotKey(o);
      if (!k) return;
      try {
        if (!storage) throw new Error("no storage");
        storage.setItem(k, JSON.stringify(value2));
        persistent = true;
      } catch {
        persistent = false;
      }
    }
    function setDirty(o, dirty) {
      const k = dirtyKey(o);
      if (!k) return;
      heldDirty.delete(k);
      try {
        if (!storage) throw new Error("no storage");
        if (dirty) storage.setItem(k, "1");
        else storage.removeItem(k);
      } catch {
        if (dirty) heldDirty.add(k);
      }
    }
    function isDirty(o) {
      const k = dirtyKey(o);
      if (!k) return false;
      if (heldDirty.has(k)) return true;
      try {
        return storage?.getItem(k) === "1";
      } catch {
        return false;
      }
    }
    let value = readSlot(owner);
    const emit = () => {
      for (const listener of listeners2) listener();
    };
    function clearTimers() {
      if (pushTimer) clearTimeout(pushTimer);
      if (retryTimer) clearTimeout(retryTimer);
      pushTimer = null;
      retryTimer = null;
    }
    function otherPlayer() {
      const now = cloud?.getSession?.()?.playerId;
      return owner.kind === "account" && now !== owner.playerId && (now !== void 0 || awaited);
    }
    function checkPlayer() {
      if (otherPlayer()) throw new HubSdkError("session_closed", "This page is not signed in as the player of this progress; it waits on the device for them");
    }
    async function readCloud(api, at) {
      for (; ; ) {
        checkPlayer();
        try {
          return await api.loadSave();
        } catch (error) {
          if (at !== epoch || !stillArriving(error)) throw error;
          awaited = true;
          await new Promise((resolve) => setTimeout(resolve, ARRIVING_MS));
          if (at !== epoch) throw error;
        }
      }
    }
    function schedulePush(delay) {
      if (owner.kind !== "account" || !cloud) return;
      if (pushTimer) clearTimeout(pushTimer);
      pushTimer = setTimeout(() => {
        pushTimer = null;
        void push();
      }, delay);
    }
    function push(force = false) {
      if (pushing) {
        return pushing.then(() => owner.kind === "account" && (force || isDirty(owner)) ? push(force) : void 0);
      }
      const o = owner;
      const api = cloud;
      const at = epoch;
      if (o.kind !== "account" || !api?.loadSave || !api.writeSave) return Promise.resolve();
      status = "syncing";
      emit();
      const startRevision = revision;
      pushing = (async () => {
        await null;
        try {
          let remote = await readCloud(api, at);
          if (at !== epoch) return;
          let fromRemote = false;
          for (let attempt = 0; ; attempt += 1) {
            const theirs = remote.data ? fromCloud(remote.data) : null;
            const ours = model.merge(readSlot(o), value);
            value = theirs ? model.merge(ours, theirs) : ours;
            if (theirs && stable(value) !== stable(ours)) fromRemote = true;
            writeSlot(o, value);
            const body = toCloud(value);
            encodeSave(body);
            const base = remote.data ? remote.version : "";
            cloudVersion = base;
            if (stable(body) === stable(toCloud(theirs ?? model.empty()))) break;
            try {
              checkPlayer();
              const saved = await api.writeSave(body, base === void 0 ? void 0 : { ifVersion: base });
              if (at !== epoch) return;
              cloudVersion = saved?.data ? saved.version : void 0;
              break;
            } catch (error) {
              if (at !== epoch) return;
              const current = conflictSave(error);
              if (!current || attempt + 1 >= CONFLICT_RETRIES) throw error;
              remote = current;
            }
          }
          if (fromRemote) options.onRemote?.(value);
          if (revision === startRevision) {
            setDirty(o, false);
            status = "synced";
          } else {
            status = "syncing";
          }
          retryMs = retryBase;
        } catch (error) {
          if (at !== epoch) return;
          failed(error);
        } finally {
          pushing = null;
          if (at === epoch) emit();
        }
      })();
      return pushing;
    }
    function failed(error) {
      options.onError?.(error);
      const arriving = stillArriving(error);
      awaited ||= arriving;
      if (isFinal(error) && (!arriving || otherPlayer())) {
        status = "error";
        return;
      }
      status = "offline";
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void push();
      }, retryMs);
      retryMs = Math.min(MAX_RETRY_MS, retryMs * 2);
    }
    function moveTo(next) {
      epoch += 1;
      awaited = false;
      cloudVersion = void 0;
      keepaliveBody = null;
      offBeforeExit?.();
      offBeforeExit = null;
      clearTimers();
      retryMs = retryBase;
      owner = next;
    }
    function flushKeepalive() {
      if (owner.kind !== "account" || !cloud?.writeSave || !isDirty(owner) || otherPlayer()) return false;
      if (pushTimer) {
        clearTimeout(pushTimer);
        pushTimer = null;
      }
      value = model.merge(value, readSlot(owner));
      const body = toCloud(value);
      let text;
      try {
        text = encodeSave(body);
      } catch (error) {
        options.onError?.(error);
        return false;
      }
      if (keepaliveBody === text) return true;
      keepaliveBody = text;
      const at = epoch;
      const base = cloudVersion;
      void cloud.writeSave(body, { keepalive: true, ifVersion: base ?? "" }).then(
        (saved) => {
          if (at !== epoch) return;
          if (keepaliveBody === text) keepaliveBody = null;
          if (saved?.version && cloudVersion === base) cloudVersion = saved.version;
        },
        (error) => {
          if (at !== epoch) {
            options.onError?.(error);
            return;
          }
          if (keepaliveBody === text) keepaliveBody = null;
          failed(error);
          emit();
        }
      );
      return true;
    }
    const importedByKey = `${key}:imported-by`;
    const notMineKey = `${key}:not-mine`;
    const heldNotMine = /* @__PURE__ */ new Set();
    let warned = false;
    function readNotMine() {
      const list = readRaw(notMineKey);
      return [...Array.isArray(list) ? list.filter((id) => typeof id === "string") : [], ...heldNotMine];
    }
    function writeMark(k, mark) {
      try {
        if (mark === null) storage?.removeItem(k);
        else storage?.setItem(k, JSON.stringify(mark));
      } catch {
      }
    }
    function importedBy() {
      const mark = readRaw(importedByKey);
      return typeof mark === "string" ? mark : null;
    }
    function mergeToFit(account, added) {
      const merged = model.merge(account, model.normalize(added));
      try {
        encodeSave(toCloud(merged));
        return merged;
      } catch (error) {
        options.onError?.(error);
        return null;
      }
    }
    async function addDevice(rules, o, api, at, shown) {
      let remote = await api.loadSave();
      const takenBefore = importedBy();
      const hasAll = (account) => !rules.from(readSlot({ kind: "device" }), account);
      const refused = (gone = false) => {
        let keep = takenBefore !== null || importedBy() !== o.playerId;
        try {
          keep ||= !gone && hasAll(readSlot(o));
        } catch {
        }
        if (!keep) writeMark(importedByKey, null);
        return "failed";
      };
      try {
        for (let attempt = 0; ; attempt += 1) {
          if (at !== epoch) return refused();
          const takenBy = importedBy();
          if (takenBy !== null && takenBy !== o.playerId) return "failed";
          const theirs = remote.data ? fromCloud(remote.data) : null;
          const ours = model.merge(value, readSlot(o));
          const account = theirs ? model.merge(ours, theirs) : ours;
          const device = readSlot({ kind: "device" });
          const added = rules.from(device, account);
          if (!added && takenBefore !== o.playerId && [model.empty(), model.normalize(null)].some((none) => stable(device) === stable(none))) return refused(true);
          const next = added ? mergeToFit(account, added) : account;
          if (!next) return refused();
          const shrunk = stable(device) !== stable(shown) && stable(model.merge(device, shown)) !== stable(device);
          if (shrunk && rules.from(shown, next)) return refused(true);
          const body = toCloud(next);
          const base = remote.data ? remote.version : "";
          const sent = revision;
          writeMark(importedByKey, o.playerId);
          if (importedBy() !== o.playerId) throw new Error("This browser cannot store whose progress this is");
          let version = base;
          let lost = null;
          try {
            checkPlayer();
            if (stable(body) !== stable(toCloud(theirs ?? model.empty()))) {
              const saved = await api.writeSave(body, base === void 0 ? void 0 : { ifVersion: base });
              version = saved?.data ? saved.version : void 0;
            }
          } catch (error) {
            const current = conflictSave(error);
            if (current && attempt + 1 < CONFLICT_RETRIES) {
              remote = current;
              continue;
            }
            if (current || isFinal(error)) throw error;
            lost = error;
          }
          if (importedBy() === null) writeMark(importedByKey, o.playerId);
          if (at !== epoch) return "pending";
          try {
            value = model.merge(model.merge(value, readSlot(o)), next);
            writeSlot(o, value);
            if (lost !== null) {
              setDirty(o, true);
              failed(lost);
            } else {
              cloudVersion = version;
              if (revision === sent) {
                setDirty(o, false);
                status = "synced";
              } else {
                status = "syncing";
              }
            }
            if (theirs && stable(account) !== stable(ours)) options.onRemote?.(value);
            emit();
            return status === "synced" && hasAll(value) ? "added" : "pending";
          } catch (error) {
            options.onError?.(error);
            return "pending";
          }
        }
      } catch (error) {
        options.onError?.(error);
        return refused();
      }
    }
    async function findImport() {
      const rules = options.import;
      if (!rules || !cloud?.importStatus || !cloud.recordImport) return null;
      await pushing?.catch(() => void 0);
      const o = owner;
      const api = cloud;
      const at = epoch;
      if (o.kind !== "account" || status !== "synced") return null;
      const takenBy = importedBy();
      if (takenBy !== null && takenBy !== o.playerId || readNotMine().includes(o.playerId)) return null;
      const device = readSlot({ kind: "device" });
      const next = rules.from(device, value);
      if (next ? !mergeToFit(value, next) : takenBy !== o.playerId) return null;
      const hub = await api.importStatus();
      if (at !== epoch || otherPlayer() || !hub || hub.decision !== null) return null;
      if (!next) {
        await api.recordImport("imported");
        return null;
      }
      return {
        accountName: hub.accountName,
        summary: rules.summary?.(device, value) ?? [],
        async accept() {
          while (pushing) await pushing.catch(() => void 0);
          if (at !== epoch) return "failed";
          const adding = addDevice(rules, o, api, at, device).catch((error) => {
            options.onError?.(error);
            return "failed";
          }).finally(() => {
            pushing = null;
          });
          pushing = adding.then(() => void 0);
          const result = await adding;
          if (result !== "added") return result;
          try {
            if (at !== epoch || otherPlayer()) return "pending";
            await api.recordImport("imported");
            return "imported";
          } catch (error) {
            options.onError?.(error);
            return "pending";
          }
        },
        async decline() {
          heldNotMine.add(o.playerId);
          writeMark(notMineKey, [...new Set(readNotMine())].slice(-50));
        }
      };
    }
    const store = {
      get: () => value,
      owner: () => owner,
      sync: () => status,
      persistent: () => persistent,
      update(advance) {
        if (owner.kind !== "pending") value = model.merge(value, readSlot(owner));
        value = model.merge(value, model.normalize(advance(value)));
        revision += 1;
        writeSlot(owner, value);
        if (owner.kind === "account") {
          setDirty(owner, true);
          schedulePush(pushDelay);
        }
        emit();
        return value;
      },
      refresh() {
        if (owner.kind === "pending") return;
        value = model.merge(value, readSlot(owner));
        emit();
      },
      watches(changed) {
        return changed === null || changed === slotKey(owner);
      },
      subscribe(listener) {
        listeners2.add(listener);
        return () => {
          listeners2.delete(listener);
        };
      },
      hold() {
        if (owner.kind === "pending") return;
        moveTo({ kind: "pending" });
        cloud = null;
        value = model.empty();
        status = "local";
        emit();
      },
      async attach(api, playerId) {
        if (!playerId) throw new HubSdkError("bad_player", "attach needs a player id");
        const earned = owner.kind === "pending" ? value : null;
        const next = { kind: "account", playerId };
        moveTo(next);
        cloud = api;
        if (options.import && !warned && (!api.importStatus || !api.recordImport)) {
          warned = true;
          console.warn("hub-sdk: the import question never appears: attach() got an object without importStatus and recordImport. Pass the SDK itself, or add both to the wrapper.");
        }
        offBeforeExit = api.onBeforeExit?.(() => void flushKeepalive()) ?? null;
        value = readSlot(next);
        if (earned) {
          value = model.merge(value, earned);
          writeSlot(next, value);
          setDirty(next, true);
        }
        status = "local";
        emit();
        await push(true);
      },
      release() {
        if (owner.kind === "device") return;
        const earned = owner.kind === "pending" ? value : null;
        moveTo({ kind: "device" });
        cloud = null;
        value = readSlot(owner);
        if (earned) {
          value = model.merge(value, earned);
          writeSlot(owner, value);
        }
        status = "local";
        emit();
      },
      flushKeepalive,
      flush() {
        if (owner.kind !== "account" || !cloud) return Promise.resolve();
        if (pushTimer) {
          clearTimeout(pushTimer);
          pushTimer = null;
        }
        return push();
      },
      async importOffer() {
        try {
          return await findImport();
        } catch (error) {
          options.onError?.(error);
          return null;
        }
      }
    };
    return store;
  }
  function hubVisitStarting(game, hash, session) {
    const fragment = hash ?? (typeof location !== "undefined" ? location.hash : "");
    if (readTicketParam(fragment)) return true;
    try {
      const store = session ?? browserKeyValue("session");
      return store.getItem(`hub:${game}:session`) !== null;
    } catch {
      return false;
    }
  }

  // packages/hub-sdk/src/progressImport.ts
  var IMPORT_TEXT = Object.freeze({
    question({ accountName, summary }) {
      const what = summary.length ? ` ${summary.join(", ")}.` : "";
      return `Add progress from this device to ${accountName}?${what} You can do this once for each game. If you choose Not mine, we will not ask again on this device.`;
    },
    accept: "Add it",
    decline: "Not mine",
    later: "Ask me later",
    imported: "Added to your account.",
    pending: "Added on this device. The hub does not have all of it yet. The game tries again by itself.",
    failed: "Nothing was added. Try again later."
  });

  // packages/hub-sdk/src/env.ts
  function defaultEnv() {
    if (typeof window === "undefined") {
      throw new HubSdkError("no_window", "createHubSdk() needs a browser, or pass an env for tests");
    }
    return {
      hubUrl: "/hub/",
      local: browserKeyValue("local"),
      session: browserKeyValue("session"),
      now: () => Date.now(),
      readHash: () => window.location.hash,
      writeHash: (hash) => {
        const next = `${window.location.pathname}${window.location.search}${hash}`;
        window.history.replaceState(null, "", next);
      },
      assign: (url) => {
        window.location.assign(url);
      },
      releasePointer: () => {
        if (document.pointerLockElement) document.exitPointerLock();
      },
      clearBeforeUnload: () => {
        window.onbeforeunload = null;
      }
    };
  }
  function resolveHubEnv(env) {
    const browser = typeof window !== "undefined" ? defaultEnv() : null;
    const writeHash = env.writeHash ?? browser?.writeHash ?? (() => void 0);
    return {
      hubUrl: env.hubUrl ?? browser?.hubUrl ?? "/hub/",
      local: env.local ?? browser?.local ?? memoryKeyValue(),
      session: env.session ?? browser?.session ?? memoryKeyValue(),
      now: env.now ?? browser?.now ?? (() => Date.now()),
      readHash: env.readHash ?? browser?.readHash ?? (() => ""),
      writeHash: (hash) => {
        try {
          writeHash(hash);
        } catch {
        }
      },
      assign: env.assign ?? browser?.assign ?? (() => void 0),
      releasePointer: env.releasePointer ?? browser?.releasePointer ?? (() => void 0),
      clearBeforeUnload: env.clearBeforeUnload ?? browser?.clearBeforeUnload ?? (() => void 0)
    };
  }

  // packages/hub-sdk/src/inventory.ts
  var GOALS = {
    "hpos10i.emeralds_complete": { data: { count: 8, godMode: false }, itemId: "hpos_speed_trail" },
    "nobu.kennel_complete": { data: { all: true }, itemId: "pet_kennel_pup" },
    "sproto.gauntlet_complete": { data: { complete: true, godMode: false }, itemId: "duel_warlock_robe" },
    "openworld.boss_defeated": { data: { boss: "scrapjaw", godMode: false }, itemId: "pet_scrapjaw" },
    "arcade.campaign_complete": { data: { complete: true }, itemId: "arc_the_remote" }
  };
  var goalSends = /* @__PURE__ */ new WeakMap();
  var itemIds = (value) => Array.isArray(value) ? value.filter((id) => typeof id === "string" && id !== "") : [];
  var undecided = (error) => !(error instanceof HubSdkError) || error.retryable;
  async function reportGoal(sdk, init, goal, facts = {}) {
    let send;
    try {
      const rule = Object.prototype.hasOwnProperty.call(GOALS, goal) ? GOALS[goal] : void 0;
      if (!rule || facts.godMode || init.items?.includes(rule.itemId)) return [];
      const sends = goalSends.get(sdk) ?? /* @__PURE__ */ new Map();
      goalSends.set(sdk, sends);
      const id = `${init.playerId}
${goal}`;
      send = sends.get(id) ?? { key: `goal:${goal}:${crypto.randomUUID()}`, open: true };
      sends.set(id, send);
      if (!send.open) return [];
      send.open = false;
      return itemIds((await sdk.reportEvent(goal, { ...facts, ...rule.data }, send.key)).granted_items);
    } catch (error) {
      if (send) send.open = undecided(error);
      return error instanceof HubSdkError ? itemIds(error.details?.granted_items) : [];
    }
  }
  function usableHere(def, target, competitive) {
    const use = def?.uses[target];
    return use && !(competitive && use.kind === "perk") ? use : null;
  }
  function earnedText(def, targetNames) {
    const places = Object.entries(targetNames).filter(([target]) => def.uses[target]).map(([, name]) => name);
    const last = places.pop();
    if (!last) return `You earned ${def.name}.`;
    return `You earned ${def.name}. Use it in ${places.length ? `${places.join(", ")} and ` : ""}${last}.`;
  }
  var NOT_NOW = ["too_soon", "rate_limited", "maintenance"];
  function waitingText(name, error) {
    const code = error?.code;
    if (code === "session_closed") return `Your ${name} is saved. Sign in to receive it.`;
    return `${NOT_NOW.includes(code) ? "" : "The hub did not answer. "}Your ${name} is saved and will be sent again.`;
  }
  var ITEM_TEXT = Object.freeze({
    worn: "Worn",
    owned: "Owned",
    locked: "Locked",
    loading: "Loading your items…",
    failed: "Your items could not be loaded."
  });
  var REFUSED = {
    not_owned: "That item is not on this account, so nothing changed.",
    bad_slot: "That item cannot be worn there, so nothing changed.",
    stale_seq: "This was changed on another screen. Here is what is saved now.",
    no_session: "You are not connected to the hub, so nothing changed.",
    session_closed: "Your hub session has ended, so nothing changed. Sign in again.",
    unsupported: "The hub does not have items yet, so nothing changed.",
    rate_limited: "That was too many changes at once, so this one was not saved. Wait a minute."
  };
  function equipText(result) {
    const { ok, reason, code } = result ?? {};
    if (ok === true) return "";
    const why = String(reason ?? code);
    return Object.prototype.hasOwnProperty.call(REFUSED, why) ? REFUSED[why] : "The hub did not answer, so this change may not be saved.";
  }
  var known = /* @__PURE__ */ new WeakMap();
  var pause = (ms) => new Promise((done) => setTimeout(done, ms));
  async function announceEarned(sdk, init, show, granted) {
    if (granted ? !granted.length : !init.items?.length || init.account?.guest !== false) return;
    const players = known.get(sdk) ?? /* @__PURE__ */ new Map();
    known.set(sdk, players);
    const old = players.get(init.playerId) ?? /* @__PURE__ */ new Set();
    players.set(init.playerId, old);
    const { items: had = [], newItems = [] } = init;
    for (const id of [...had.filter((item) => !newItems.includes(item)), ...init.relics, ...init.otherRelics ?? []]) old.add(id);
    let ended = false;
    const off = sdk.onSessionState?.((state) => {
      if (state.status !== "live") ended = true;
    });
    const over = () => ended || sdk.getSession !== void 0 && sdk.getSession()?.playerId !== init.playerId;
    try {
      let waited = 0;
      for (const at of granted ? [0, 4e3] : [2e3, 6e3]) {
        await pause(at - waited);
        waited = at;
        if (over() || !granted && !sdk.supports?.("items.v1")) return;
        const inventory = await sdk.getInventory?.().catch(() => null);
        if (over()) return;
        if (!inventory) continue;
        const { defs, items, targetNames, worn } = inventory;
        const fromHere = (def) => granted ? granted.includes(def.id) : def.sourceGame === worn.game?.target && !newItems.includes(def.id);
        for (const { id, from } of items) {
          const def = defs.get(id);
          if (!def || !fromHere(def) || old.has(id)) continue;
          old.add(id);
          if (from !== "derived") show({ def, text: earnedText(def, targetNames) });
        }
        if (![...defs.values()].some((def) => def.status === "live" && fromHere(def) && !old.has(def.id))) return;
      }
    } finally {
      off?.();
    }
  }
  var LOOK_ID = /^[a-z0-9_]{1,48}$/;
  function readLook(value) {
    const out = {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return out;
    for (const [slot, id] of Object.entries(value)) {
      if (LOOK_ID.test(slot) && typeof id === "string" && LOOK_ID.test(id)) out[slot] = id;
    }
    return out;
  }
  var emptyRow = (target) => ({ target, slots: {}, seq: 0, updatedAt: 0 });
  function noSessionInventory() {
    return { catalogVersion: "", defs: /* @__PURE__ */ new Map(), targetNames: {}, matureOk: false, items: [], worn: { hub: emptyRow("hub"), game: null }, shown: {} };
  }
  function noSessionEquip(input) {
    return { ok: false, v: 1, ...emptyRow(input.target), reason: "no_session" };
  }
  var READ_WAIT_MS = 5e3;
  function createInventoryClient(options) {
    let version = "";
    let defs = /* @__PURE__ */ new Map();
    let targetNames = {};
    let visit = 0;
    const stored = /* @__PURE__ */ new Map();
    const sentLast = /* @__PURE__ */ new Map();
    let holder = null;
    let skew = null;
    let queue = Promise.resolve();
    const sessionNow = () => options.session?.() ?? null;
    function caller() {
      const mine = visit;
      const asked = sessionNow();
      if (asked !== null && asked !== holder) {
        stored.clear();
        sentLast.clear();
        holder = asked;
      }
      return () => {
        const now = sessionNow();
        return mine === visit && (now === null ? asked === null || asked === holder : now === asked);
      };
    }
    const overForThem = () => new HubSdkError("no_session", "The session of this call is over");
    const copy = ({ target, slots, seq, updatedAt }) => ({ target, slots: { ...slots }, seq, updatedAt });
    function note(row) {
      if (!row || !Number.isSafeInteger(row.seq) || row.seq < (stored.get(row.target)?.seq ?? 0)) return;
      stored.set(row.target, copy(row));
    }
    function upToDate(answer) {
      const { hub, game, games } = answer.worn;
      const own = game ?? hub;
      const renewed = (row) => {
        const known2 = stored.get(row.target);
        return known2 && known2.seq > row.seq ? copy(known2) : row;
      };
      const { slots } = renewed(own);
      const shown = { ...answer.shown };
      for (const slot of Object.keys({ ...own.slots, ...slots })) {
        const itemId = slots[slot];
        if (itemId === own.slots[slot]) continue;
        if (itemId) shown[slot] = itemId;
        else delete shown[slot];
      }
      const worn = game ? { hub, game: renewed(game) } : { hub: renewed(hub), game };
      if (games) {
        const added = [...stored.values()].filter(({ target, seq }) => target !== "hub" && seq > 0 && !games.some((row) => row.target === target));
        worn.games = [...games.map(renewed), ...added.map(copy)];
      }
      return { ...answer, worn, shown };
    }
    async function ask(known2) {
      const answer = await options.call("inventory.get", known2 ? { v: 1, catalogVersion: known2 } : { v: 1 });
      if (typeof answer.serverTime === "number") skew = answer.serverTime - options.now();
      if (Array.isArray(answer.catalog)) {
        version = answer.catalogVersion;
        defs = new Map(answer.catalog.map((def) => [def.id, def]));
        targetNames = answer.targetNames ?? {};
      }
      return answer;
    }
    async function read(same) {
      let answer = await ask(version);
      if (answer.catalogVersion !== version) {
        if (!same()) throw overForThem();
        answer = await ask("");
      }
      if (!same()) throw overForThem();
      for (const row of [answer.worn.hub, answer.worn.game, ...answer.worn.games ?? []]) note(row);
      return { catalogVersion: version, defs, targetNames, matureOk: answer.matureOk === true, items: answer.items, worn: answer.worn, shown: readLook(answer.shown) };
    }
    async function get() {
      const same = caller();
      let timer;
      const enough = new Promise((done) => {
        timer = setTimeout(done, READ_WAIT_MS);
      });
      const quiet = async () => {
        let changes;
        do {
          changes = queue;
          await Promise.race([changes, enough]);
        } while (changes !== queue);
        if (!same()) throw overForThem();
      };
      try {
        await quiet();
        const answer = await read(same);
        await quiet();
        return upToDate(answer);
      } finally {
        clearTimeout(timer);
      }
    }
    return {
      get,
      equip({ target, slot, itemId }) {
        const same = caller();
        const sent = queue.then(async () => {
          if (same() && skew === null) await read(same).catch(() => void 0);
          if (!same()) throw overForThem();
          const seq = Math.max(stored.get(target)?.seq ?? 0, sentLast.get(target) ?? 0, Math.floor(options.now() + (skew ?? 0)) - 1) + 1;
          if (skew !== null) sentLast.set(target, seq);
          try {
            const answer = await options.call("loadout.equip", { v: 1, target, slot, itemId, seq });
            if (typeof answer.ok !== "boolean") throw new HubSdkError("rpc_failed", "The hub sent an empty answer", 502);
            if (same()) note(answer);
            return answer;
          } catch (error) {
            if (same() && error instanceof HubSdkError && error.code === "bad_json") {
              sentLast.delete(target);
              skew = null;
            }
            throw error;
          }
        });
        queue = sent.catch(() => void 0);
        return sent;
      },
      mayHide: (itemId) => defs.get(itemId)?.mature !== false,
      forget() {
        visit += 1;
        stored.clear();
        sentLast.clear();
        queue = Promise.resolve();
      }
    };
  }

  // packages/hub-sdk/src/nakama.ts
  var LOCAL_NAKAMA = {
    serverUrl: "http://127.0.0.1:7350",
    serverKey: ""
  };
  var DEFAULT_REQUEST_TIMEOUT_MS = 15e3;
  function sessionVarsFromToken(token) {
    const part = token.split(".")[1];
    if (!part) return {};
    try {
      const json = JSON.parse(new TextDecoder().decode(base64UrlToBytes(part)));
      if (!json.vrs || typeof json.vrs !== "object" || Array.isArray(json.vrs)) return {};
      const out = {};
      for (const [key, value] of Object.entries(json.vrs)) {
        if (typeof value === "string") out[key] = value;
      }
      return out;
    } catch {
      return {};
    }
  }
  function tokenExpiryMs(token) {
    const part = token.split(".")[1];
    if (!part) return 0;
    try {
      const json = JSON.parse(new TextDecoder().decode(base64UrlToBytes(part)));
      return typeof json.exp === "number" && Number.isFinite(json.exp) ? json.exp * 1e3 : 0;
    } catch {
      return 0;
    }
  }
  function userIdFromToken(token) {
    const part = token.split(".")[1];
    if (!part) throw new HubSdkError("bad_token", "Session token is missing a payload");
    try {
      const json = JSON.parse(new TextDecoder().decode(base64UrlToBytes(part)));
      if (!json.uid) throw new HubSdkError("bad_token", "Session token has no user id");
      return json.uid;
    } catch (error) {
      if (error instanceof HubSdkError) throw error;
      throw new HubSdkError("bad_token", "Session token payload is not valid");
    }
  }
  function timeoutOf(value, fallback) {
    if (value === void 0) return fallback;
    return Number.isFinite(value) && value > 0 ? value : 0;
  }
  function createNakamaClient(options) {
    const serverUrl = options.serverUrl.replace(/\/$/, "");
    const serverKey = options.serverKey ?? LOCAL_NAKAMA.serverKey;
    const fetchImpl = options.fetchImpl ?? fetch;
    const defaultTimeout = timeoutOf(options.requestTimeoutMs, DEFAULT_REQUEST_TIMEOUT_MS);
    async function send(url, init, ms) {
      if (!ms) {
        const response = await fetchImpl(url, init);
        return { response, text: await response.text() };
      }
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      let timer;
      const expired = new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller?.abort();
          reject(timeoutError("Hub request", ms));
        }, ms);
      });
      try {
        return await Promise.race([
          (async () => {
            const response = await fetchImpl(url, controller ? { ...init, signal: controller.signal } : init);
            return { response, text: await response.text() };
          })(),
          expired
        ]);
      } finally {
        clearTimeout(timer);
      }
    }
    async function postAuth(path, body) {
      const { response, text } = await send(`${serverUrl}${path}`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${btoa(`${serverKey}:`)}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      }, defaultTimeout);
      if (!response.ok) throw new HubSdkError("auth_failed", text || `HTTP ${response.status}`, response.status);
      const parsed = JSON.parse(text);
      if (!parsed.token) throw new HubSdkError("auth_failed", "Auth did not return a token");
      return {
        token: parsed.token,
        refreshToken: parsed.refreshToken || parsed.refresh_token || "",
        userId: userIdFromToken(parsed.token)
      };
    }
    return {
      async authenticateDevice(deviceId, vars) {
        const auth = await postAuth(
          "/v2/account/authenticate/device?create=true",
          vars ? { id: deviceId, vars } : { id: deviceId }
        );
        return { token: auth.token, userId: auth.userId };
      },
      async authenticateCustom(id, create = false, vars) {
        const params = new URLSearchParams({ create: create ? "true" : "false" });
        const body = vars ? { id, vars } : { id };
        const auth = await postAuth(`/v2/account/authenticate/custom?${params}`, body);
        if (!auth.refreshToken) throw new HubSdkError("auth_failed", "Auth did not return a refresh token");
        return auth;
      },
      async sessionRefresh(refreshToken) {
        const auth = await postAuth("/v2/account/session/refresh", { token: refreshToken });
        return { token: auth.token, refreshToken: auth.refreshToken || refreshToken };
      },
      async rpc(id, body, opts) {
        const params = new URLSearchParams({ unwrap: "true" });
        const headers = { "Content-Type": "application/json" };
        if (!opts?.token) throw new HubSdkError("unauthorized", "Missing session");
        headers.Authorization = `Bearer ${opts.token}`;
        const { response, text } = await send(`${serverUrl}/v2/rpc/${encodeURIComponent(id)}?${params}`, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          keepalive: opts?.keepalive
        }, timeoutOf(opts?.timeoutMs, defaultTimeout));
        if (!response.ok) {
          let details;
          try {
            details = errorDetails(JSON.parse(text));
          } catch {
            details = void 0;
          }
          throw new HubSdkError("rpc_failed", text || `HTTP ${response.status}`, response.status, void 0, void 0, void 0, details);
        }
        if (!text && opts.needsAnswer) throw new HubSdkError("rpc_failed", "The hub sent an empty answer", 502);
        const parsed = text ? JSON.parse(text) : {};
        if (parsed.error) {
          const num = (value) => typeof value === "number" ? value : void 0;
          const sessionCapLeft = num(parsed.sessionCapLeft);
          const dailyCapLeft = num(parsed.dailyCapLeft);
          const capLeft = num(parsed.capLeft) ?? sessionCapLeft ?? dailyCapLeft;
          throw new HubSdkError(parsed.error, parsed.message || parsed.error, bodyStatus(parsed), capLeft, sessionCapLeft, dailyCapLeft, errorDetails(parsed));
        }
        return parsed;
      }
    };
  }

  // packages/hub-sdk/src/features.ts
  var HUB_FEATURES = ["identity.v1", "import.v1", "items.v1", "rewards.v1", "friends.v1", "party.v1", "ghosts.v1"];
  function readFeatures(value) {
    if (!Array.isArray(value)) return [];
    return value.filter((name) => typeof name === "string" && /^[a-z0-9_.-]{1,40}$/.test(name));
  }

  // packages/hub-sdk/src/liveFeatures.ts
  var NONE = { status: "none" };
  var LOOK_AGAIN_MS = 6e4;
  var SERVER_REASONS = { expired: "expired", superseded: "superseded", signed_out: "signed_out", closed: "closed" };
  function readAccount(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return void 0;
    const { name, guest, matureOk } = value;
    return { name: typeof name === "string" && name ? name : null, guest: guest === true, matureOk: matureOk === true };
  }
  function createLiveFeatures(link) {
    let features = null;
    let account;
    let worn;
    let state = NONE;
    let leaseTimer = null;
    let request = null;
    let visit = 0;
    const here = () => `${visit} ${link.sid()}`;
    let askedAt = 0;
    let told = false;
    let watching = false;
    let unfinished = 0;
    let kept = null;
    let moment = 0;
    let dressed = null;
    const wearerNow = () => JSON.stringify(link.wearer());
    const listeners2 = /* @__PURE__ */ new Set();
    const inventory = createInventoryClient({ call: (id, body) => link.call(id, body), now: () => link.resolved.now(), session: () => link.sid() });
    function setState(next) {
      if (JSON.stringify(next) === JSON.stringify(state)) return true;
      state = next;
      for (const listener of [...listeners2]) {
        try {
          listener({ ...state });
        } catch (error) {
          console.warn("hub-sdk: a session-state listener failed", error);
        }
      }
      return state === next;
    }
    function clearLease() {
      if (leaseTimer !== null) clearTimeout(leaseTimer);
      leaseTimer = null;
    }
    function end(reason, savesContinue) {
      clearLease();
      setState({ status: "ended", reason, savesContinue, ...!savesContinue && !link.lost() ? { atLoad: true } : {} });
    }
    function watchLease(leaseUntil) {
      clearLease();
      if (typeof setTimeout !== "function") return;
      leaseTimer = setTimeout(() => {
        leaseTimer = null;
        if (!link.active()) return;
        const asked = here();
        void ask().catch(() => {
          if (asked === here() && link.active() && state.status !== "ended") end("expired", true);
        });
      }, Math.max(0, leaseUntil - link.resolved.now()) + 1e3);
      leaseTimer.unref?.();
    }
    function readSession(value, serverTime) {
      const row = value && typeof value === "object" ? value : null;
      told = typeof row?.state === "string";
      if (!row) {
        if (state.status === "none") setState({ status: "live" });
        return;
      }
      const reason = typeof row.state === "string" ? SERVER_REASONS[row.state] : void 0;
      if (reason === "signed_out") {
        link.signedOut();
        end(reason, false);
        return;
      }
      if (reason) {
        end(reason, true);
        return;
      }
      if (typeof row.leaseUntil !== "number" || typeof serverTime !== "number") {
        setState({ status: "live" });
        return;
      }
      const left = row.leaseUntil - serverTime;
      const until = link.resolved.now() + left;
      const known2 = state.status === "live" ? state.leaseUntil : void 0;
      const leaseUntil = known2 !== void 0 && Math.abs(known2 - until) < 1e3 ? known2 : until;
      if (setState({ status: "live", leaseUntil })) watchLease(leaseUntil);
    }
    const asking = () => moment += 1;
    function withRow(look2, slots) {
      if (Object.entries(look2).some(([slot, itemId]) => !(slot in slots) && inventory.mayHide(itemId))) return void 0;
      const out = { ...look2 };
      for (const [slot, itemId] of Object.entries(slots)) {
        if (itemId) out[slot] = itemId;
        else delete out[slot];
      }
      return out;
    }
    function dress(wearer, { slots, seq }) {
      if (dressed?.wearer === wearer && seq < dressed.seq) return;
      dressed = { wearer, slots: { ...slots }, seq, at: asking() };
      if (worn && wearer === wearerNow()) worn = withRow(worn, slots);
      if (kept?.worn && wearer === kept.wearer) kept.worn = withRow(kept.worn, slots);
    }
    function read(profile, since) {
      const body = profile;
      askedAt = link.resolved.now();
      features = readFeatures(body.features);
      if (body.account !== void 0) account = readAccount(body.account);
      if (body.worn !== void 0) {
        worn = readLook(body.worn);
        if (dressed && dressed.at > since && dressed.wearer === wearerNow()) worn = withRow(worn, dressed.slots);
      }
      readSession(body.session, body.serverTime);
    }
    function ask() {
      const asked = here();
      if (request?.of === asked) return request.answer;
      askedAt = link.resolved.now();
      const since = asking();
      const answer = link.call("profile.get", {}).then((profile) => {
        if (asked === here() && link.active()) read(profile, since);
      }).finally(() => {
        if (request?.answer === answer) request = null;
      });
      request = { of: asked, answer };
      return answer;
    }
    const explains = () => features?.includes("identity.v1") === true;
    function look() {
      if (!link.active() || features !== null && !explains()) return;
      void ask().catch(() => void 0);
    }
    function onVisible() {
      if (document.visibilityState === "visible" && Math.abs(link.resolved.now() - askedAt) >= LOOK_AGAIN_MS) look();
    }
    function watchPage(on) {
      if (on === watching || typeof document === "undefined" || typeof document.addEventListener !== "function") return;
      watching = on;
      if (on) document.addEventListener("visibilitychange", onVisible);
      else document.removeEventListener("visibilitychange", onVisible);
    }
    function endClosed() {
      if (link.active() && state.status !== "ended") end("closed", true);
    }
    async function explain() {
      if (features !== null && !explains()) return false;
      const asked = here();
      told = false;
      await ask().catch(() => void 0);
      if (!told && explains() && asked === here()) endClosed();
      return explains();
    }
    async function need(feature, send) {
      const asked = here();
      const mine = visit;
      if (features === null) await ask();
      if (mine === visit && !link.active()) return link.call("profile.get", {});
      if (asked !== here()) throw new HubSdkError("no_session", "The session of this call is over");
      if (!features?.includes(feature)) throw new HubSdkError("unsupported", `This hub does not have ${feature}`);
      return send();
    }
    function noArrival() {
      if (link.arriving()) throw link.over();
    }
    const members = {
      supports: (feature) => link.active() && features !== null && features.includes(feature),
      async rpc(id, body = {}) {
        const asked = here();
        const since = asking();
        const answer = await link.call(id, body);
        if (id === "profile.get" && answer && typeof answer === "object" && asked === here() && link.active()) read(answer, since);
        return answer;
      },
      sessionState: () => ({ ...state }),
      onSessionState(listener) {
        listeners2.add(listener);
        return () => {
          listeners2.delete(listener);
        };
      },
      async setMatureOk(ok) {
        if (!link.active()) throw new HubSdkError("no_session", "There is no hub session");
        noArrival();
        const asked = here();
        const answer = await need("identity.v1", () => link.call("account.mature_set", { ok }));
        const matureOk = answer.matureOk === true;
        if (account && asked === here()) account = { ...account, matureOk };
        return { matureOk };
      },
      async importStatus() {
        if (!link.active() || !link.verified() || link.arriving()) return null;
        try {
          const answer = await need("import.v1", () => !account || account.guest ? null : link.call("account.import_get", {}));
          if (typeof answer?.name !== "string" || !answer.name) return null;
          return { decision: answer.decision === "imported" ? "imported" : null, accountName: answer.name };
        } catch {
          return null;
        }
      },
      async recordImport(decision) {
        if (!link.active()) throw new HubSdkError("no_session", "There is no hub session");
        noArrival();
        await need("import.v1", () => link.call("account.import_decide", { decision }));
      },
      async getInventory() {
        if (!link.active() && !link.lost()) return noSessionInventory();
        noArrival();
        return need("items.v1", () => inventory.get());
      },
      async equipItem(input) {
        if (!link.active() && !link.lost()) return noSessionEquip(input);
        noArrival();
        const sid = link.sid();
        const wearer = link.wearer();
        let answer = null;
        try {
          return answer = await need("items.v1", () => inventory.equip(input));
        } finally {
          if (wearer && answer?.target === wearer.game && answer.slots) {
            dress(JSON.stringify(wearer), answer);
          } else {
            if (sid === link.sid()) worn = void 0;
            if (kept) kept.worn = void 0;
          }
        }
      }
    };
    function opened() {
      if (state.status === "none" && kept?.sid === link.sid()) {
        features ??= kept.features;
        account ??= kept.account;
        worn ??= kept.worn;
        const { state: was } = kept;
        if (!setState(was)) return;
        if (was.status === "live" && was.leaseUntil) watchLease(was.leaseUntil);
      }
      if (state.status === "none" && !setState({ status: "live" })) return;
      watchPage(true);
    }
    function stillEnded() {
      if (state.status !== "none") return;
      const was = kept?.state;
      if (was?.status === "ended" && !was.savesContinue) setState(was);
      else end("signed_out", false);
    }
    function forget2() {
      request = null;
      askedAt = 0;
      features = null;
      account = void 0;
      worn = void 0;
      inventory.forget();
      clearLease();
      setState(NONE);
    }
    return {
      members,
      begin() {
        visit += 1;
        const same = unfinished > 0 && state.status === "none" && kept?.sid === link.sid();
        if (!same) kept = { sid: link.sid(), wearer: wearerNow(), state, features, account, worn };
        unfinished += 1;
        forget2();
        const mine = visit;
        return () => {
          unfinished -= 1;
          if (mine === visit) {
            if (link.active()) opened();
            else if (link.ended()) stillEnded();
          }
          if (!unfinished) kept = null;
        };
      },
      forget: forget2,
      asking,
      read,
      decorate(result) {
        if (features?.length) result.features = [...features];
        if (account) result.account = { ...account };
        if (worn) result.worn = { ...worn };
        return result;
      },
      opened,
      end,
      stillEnded,
      look,
      async closed() {
        if (features !== null && !explains()) return endClosed();
        const asked = here();
        if (!await explain() && asked === here()) endClosed();
      },
      explain,
      isOver: () => state.status === "ended",
      stop() {
        visit += 1;
        kept = null;
        clearLease();
        watchPage(false);
        setState(NONE);
      }
    };
  }

  // packages/hub-sdk/src/visit.ts
  var RESERVED_HASH_KEYS = ["t", "state", "signin", "from", "realm", "reset", "g"];
  function signInKey(game) {
    return `hub:${game}:signin`;
  }
  function visitKey(game) {
    return `hub:${game}:visit`;
  }
  var DEEP_LINK_MS = 15 * 6e4;
  function readJson(store, key) {
    try {
      const value = JSON.parse(store.getItem(key) ?? "null");
      return value && typeof value === "object" && !Array.isArray(value) ? value : null;
    } catch {
      return null;
    }
  }
  function forgetKey(store, key) {
    try {
      store.removeItem(key);
    } catch {
    }
  }
  function readMark(store, game) {
    const mark = readJson(store, visitKey(game));
    if (typeof mark?.t !== "string" || mark.kind !== "portal" && mark.kind !== "signed_in") return null;
    return { t: mark.t, kind: mark.kind, verified: mark.verified === true };
  }
  function takeSignIn(store, game, state) {
    const record2 = readJson(store, signInKey(game));
    forgetKey(store, signInKey(game));
    if (!record2 || !state || record2.state !== state) return null;
    return {
      state,
      search: typeof record2.search === "string" ? record2.search : "",
      hash: typeof record2.hash === "string" ? record2.hash : "",
      at: typeof record2.at === "number" ? record2.at : 0
    };
  }
  function hostOf(url) {
    if (!url || !/^https?:\/\//i.test(url)) return null;
    try {
      return new URL(url).host;
    } catch {
      return null;
    }
  }
  function hubHostOf(hubUrl, pageHost) {
    return hostOf(hubUrl) ?? (pageHost.startsWith("play.") ? pageHost.slice("play.".length) : null);
  }
  function isLocalHost(host) {
    return /^(localhost|[a-z0-9.-]+\.localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
  }
  function ticketOrigin(referrer, pageHost, hubHost) {
    const from = hostOf(referrer);
    if (!from) return { verified: false };
    if (hubHost && from === hubHost) return { verified: true };
    if (!hubHost || from === pageHost) return { verified: false };
    if (isLocalHost(pageHost) && isLocalHost(from)) return { verified: false };
    return null;
  }
  function openedWith(ticket, navigation) {
    try {
      const page = navigation ?? performance.getEntriesByType("navigation")[0];
      if (!page) return true;
      if (page.type !== "navigate") return false;
      const first = readHashParam(new URL(page.name).hash, "t");
      return first === null || first === ticket;
    } catch {
      return true;
    }
  }
  var answers = /* @__PURE__ */ new WeakMap();
  function beginHubVisit(gameId, env = {}) {
    const game = canonicalGameId(gameId);
    const location2 = env.location ?? (typeof window === "undefined" ? void 0 : window.location);
    if (!game || !location2) return { kind: "none" };
    const before = answers.get(location2);
    const ticket = readHashParam(location2.hash, "t");
    const same = ticket === null || ticket === before?.ticket && before.start.kind !== "refused";
    if (before && before.game === game && same) return { ...before.start };
    const came = before ? before.came && before.ticket === ticket : openedWith(ticket, env.navigation);
    const start = judge(game, env, location2, ticket, came);
    answers.set(location2, { game, ticket, came, start });
    return { ...start };
  }
  function judge(game, env, location2, ticket, came) {
    const session = env.session ?? browserKeyValue("session");
    const now = env.now ?? (() => Date.now());
    const replaceUrl = env.replaceUrl ?? ((url) => window.history.replaceState(window.history.state, "", url));
    const state = readHashParam(location2.hash, "state");
    const cancelled = readHashParam(location2.hash, "signin") === "cancelled";
    const own = dropHashParams(location2.hash, ["t", "state", "signin"]);
    const hint = readHashParam(location2.hash, "g");
    function show(search, hash, withTicket) {
      const rest = hash.replace(/^#/, "");
      const parts = [withTicket === null ? "" : `t=${encodeURIComponent(withTicket)}`, rest].filter(Boolean);
      try {
        replaceUrl(`${location2.pathname}${search}${parts.length ? `#${parts.join("&")}` : ""}`);
      } catch {
      }
    }
    function restore(record3, withTicket) {
      if (now() - record3.at > DEEP_LINK_MS) return show(location2.search, own, withTicket);
      const back = dropHashParams(record3.hash, RESERVED_HASH_KEYS).slice(1);
      show(record3.search, [hint === null ? "" : `g=${encodeURIComponent(hint)}`, back].filter(Boolean).join("&"), withTicket);
    }
    function remember2(mark) {
      try {
        session.setItem(visitKey(game), JSON.stringify(mark));
      } catch {
      }
    }
    const record2 = state === null ? null : takeSignIn(session, game, state);
    if (cancelled && ticket === null && record2) {
      restore(record2, null);
      return { kind: "cancelled" };
    }
    if (ticket !== null && record2) {
      restore(record2, ticket);
      remember2({ t: ticket, kind: "signed_in", verified: true });
      return { kind: "signed_in" };
    }
    if (ticket === null) {
      if (cancelled || state !== null) show(location2.search, own, null);
      return { kind: readJson(session, `hub:${game}:session`) ? "resume" : "none" };
    }
    const known2 = readMark(session, game);
    if (known2?.t === ticket) {
      if (cancelled || state !== null) show(location2.search, own, ticket);
      return known2.kind === "signed_in" ? { kind: "signed_in" } : { kind: "portal", verified: known2.verified };
    }
    const referrer = env.referrer ?? (typeof document === "undefined" ? "" : document.referrer);
    const from = ticketOrigin(referrer, location2.host, hubHostOf(env.hubUrl, location2.host));
    if (!from) {
      show(location2.search, own, null);
      return { kind: "refused", reason: "origin" };
    }
    if (cancelled || state !== null) show(location2.search, own, ticket);
    const verified = from.verified && came;
    remember2({ t: ticket, kind: "portal", verified });
    return { kind: "portal", verified };
  }
  function isVerifiedVisit(game, ticket, session) {
    const mark = readMark(session, game);
    return mark !== null && mark.t === ticket && mark.verified;
  }
  var pages = /* @__PURE__ */ new WeakMap();
  function visitEnvOf(env, resolved) {
    const visit = { hubUrl: resolved.hubUrl, session: resolved.session, now: resolved.now, ...env.visit };
    if (visit.location) {
      const hash = resolved.readHash();
      const ticket = readHashParam(hash, "t");
      if (ticket === null || ticket === readHashParam(visit.location.hash, "t")) return visit;
      const now2 = typeof window !== "undefined" && window.location.host === visit.location.host ? window.location : visit.location;
      const { host, pathname, search } = now2;
      return { ...visit, location: { host, pathname, search, hash }, navigation: { type: "reload", name: "" } };
    }
    if (!env.readHash && typeof window !== "undefined") return visit;
    const page = typeof window === "undefined" ? null : window.location;
    const now = { host: page?.host ?? "", pathname: page?.pathname ?? "/", search: page?.search ?? "", hash: resolved.readHash() };
    const location2 = Object.assign(pages.get(env) ?? now, now);
    pages.set(env, location2);
    return {
      ...visit,
      location: location2,
      replaceUrl: visit.replaceUrl ?? ((url) => {
        const end = url.includes("#") ? url.indexOf("#") : url.length;
        const address = url.slice(0, end);
        try {
          if (page && address !== `${page.pathname}${page.search}`) window.history.replaceState(window.history.state, "", address + page.hash);
        } catch {
        }
        resolved.writeHash(url.slice(end));
      })
    };
  }
  function goSignIn(game, options, env, assign) {
    const location2 = env.location ?? window.location;
    const session = env.session ?? browserKeyValue("session");
    const base = (env.hubUrl ?? "/hub/").replace(/\/$/, "");
    const record2 = {
      state: bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32))),
      search: options.search ?? location2.search,
      hash: dropHashParams(options.hash ?? location2.hash, RESERVED_HASH_KEYS),
      at: (env.now ?? Date.now)()
    };
    try {
      if (isPageOnly(session)) throw new Error("sessionStorage is blocked");
      session.setItem(signInKey(game), JSON.stringify(record2));
    } catch {
      assign(`${base}/#from=${game}`);
      return;
    }
    assign(`${base}/#signin=${game}&state=${record2.state}`);
  }

  // packages/hub-sdk/src/live.ts
  var HUB_OUTBOX_DB = "hub-outbox";
  var HUB_OUTBOX_DB_SCOPED = "hub-outbox-scoped";
  var OUTBOX_STORE = "writes";
  var REWARD_RPCS = /* @__PURE__ */ new Set(["session.event", "tickets.earn"]);
  var SESSION_TICKET_CAP = 200;
  var LONGEST_RETRY_MS = 6 * 36e5;
  var memoryWrites = /* @__PURE__ */ new Map();
  var BROWSER_OUTBOX = { memory: memoryWrites, durable: true };
  var NO_SESSION_EARN = Object.freeze({ balance: 0, capped: false, ok: false, reason: "no_session" });
  function flatEffects(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === "number" || typeof item === "boolean" || typeof item === "string") out[key] = item;
    }
    return out;
  }
  function asRelics(value) {
    if (!Array.isArray(value)) return [];
    return value.filter((item) => typeof item === "string" && isRelicId(item));
  }
  var RELIC_ID_SHAPE = /^[a-z0-9_]{1,48}$/;
  var warnedRelics = /* @__PURE__ */ new Set();
  function otherRelicIds(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const item of value) {
      if (typeof item !== "string" || isRelicId(item) || !RELIC_ID_SHAPE.test(item) || out.includes(item)) continue;
      out.push(item);
      noteUnknownRelic(item);
    }
    return out;
  }
  function noteUnknownRelic(id) {
    if (warnedRelics.has(id)) return;
    warnedRelics.add(id);
    if (typeof console !== "undefined") console.warn(`[hub-sdk] Relic "${id}" is newer than this SDK; re-vendor @metaverse/hub-sdk to type it.`);
  }
  function clockMs(value) {
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  }
  function cloneBody(body) {
    try {
      return JSON.parse(JSON.stringify(body));
    } catch {
      throw new HubSdkError("bad_event", "The data must be plain JSON");
    }
  }
  var STORAGE_SILENT_MS = 2e3;
  var silentOps = 0;
  var inBrowser = /* @__PURE__ */ new Set();
  function answered(work) {
    return new Promise((resolve, reject) => {
      let late = false;
      const timer = setTimeout(() => {
        late = true;
        silentOps += 1;
        reject(new Error("indexedDB did not answer"));
      }, STORAGE_SILENT_MS);
      const settle = () => {
        clearTimeout(timer);
        if (late) silentOps = Math.max(0, silentOps - 1);
      };
      work.then(
        (value) => {
          settle();
          resolve(value);
        },
        (error) => {
          settle();
          reject(error);
        }
      );
    });
  }
  function useIndexedDb(box) {
    if (!box.durable || silentOps > 0) return false;
    try {
      return typeof indexedDB !== "undefined";
    } catch {
      return false;
    }
  }
  var warnedStorage = false;
  function warnStorage(error) {
    if (warnedStorage) return;
    warnedStorage = true;
    console.warn("hub-sdk: IndexedDB is not usable; unsent rewards are kept in memory until this page closes", error);
  }
  var outboxDbs = /* @__PURE__ */ new Map();
  function openOutbox(name) {
    const open = outboxDbs.get(name);
    if (open) return open;
    const opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        const keyPath = name === HUB_OUTBOX_DB ? "key" : "id";
        if (!db.objectStoreNames.contains(OUTBOX_STORE)) db.createObjectStore(OUTBOX_STORE, { keyPath });
      };
      request.onsuccess = () => {
        const db = request.result;
        const forget2 = () => {
          if (outboxDbs.get(name) === opening) outboxDbs.delete(name);
        };
        db.onversionchange = () => {
          forget2();
          db.close();
        };
        db.onclose = forget2;
        resolve(db);
      };
      request.onerror = () => reject(request.error ?? new Error("indexedDB open failed"));
    });
    outboxDbs.set(name, opening);
    opening.catch(() => {
      if (outboxDbs.get(name) === opening) outboxDbs.delete(name);
    });
    return opening;
  }
  function requestDone(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("indexedDB request failed"));
    });
  }
  function transactionDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("indexedDB transaction failed"));
      tx.onabort = () => reject(tx.error ?? new Error("indexedDB transaction aborted"));
    });
  }
  function withStore(name, mode, run) {
    return answered(storeOperation(name, mode, run));
  }
  async function storeOperation(name, mode, run) {
    let db = await openOutbox(name);
    let tx;
    try {
      tx = db.transaction(OUTBOX_STORE, mode);
    } catch (error) {
      if (error?.name !== "InvalidStateError") throw error;
      outboxDbs.delete(name);
      try {
        db.close();
      } catch {
      }
      db = await openOutbox(name);
      tx = db.transaction(OUTBOX_STORE, mode);
    }
    const done = transactionDone(tx);
    done.catch(() => void 0);
    const result = await run(tx.objectStore(OUTBOX_STORE));
    await done;
    return result;
  }
  function tokenUser(token) {
    try {
      return userIdFromToken(token);
    } catch {
      return null;
    }
  }
  function rowId(record2) {
    return JSON.stringify([tokenUser(record2.token) ?? "", record2.gameId, record2.key]);
  }
  async function readWrite(box, id) {
    const held = box.memory.get(id);
    if (held || !useIndexedDb(box)) return held ?? null;
    try {
      const row = await withStore(HUB_OUTBOX_DB_SCOPED, "readonly", (store) => requestDone(store.get(id))) ?? null;
      if (row) inBrowser.add(id);
      return row;
    } catch (error) {
      warnStorage(error);
      return null;
    }
  }
  async function listWrites(box) {
    if (!useIndexedDb(box)) return [...box.memory.values()];
    const rows = await withStore(HUB_OUTBOX_DB_SCOPED, "readonly", (store) => requestDone(store.getAll()));
    return [...rows.filter((row) => !box.memory.has(row.id ?? rowId(row))), ...box.memory.values()];
  }
  async function putWrite(box, record2) {
    const row = record2.id ? record2 : { ...record2, id: rowId(record2) };
    if (useIndexedDb(box)) {
      try {
        await withStore(HUB_OUTBOX_DB_SCOPED, "readwrite", (store) => {
          store.put(row);
        });
        inBrowser.add(row.id);
        box.memory.delete(row.id);
        return;
      } catch (error) {
        if (silentOps > 0) inBrowser.add(row.id);
        warnStorage(error);
      }
    }
    box.memory.set(row.id, row);
  }
  async function remember(box, record2) {
    const id = rowId(record2);
    const existing = await readWrite(box, id);
    if (existing) {
      if (box.memory.has(id)) await putWrite(box, existing);
      return { row: existing, known: true };
    }
    const stored = { ...record2, id, body: cloneBody(record2.body) };
    await putWrite(box, stored);
    return { row: stored, known: false };
  }
  async function waitingRewards(box, session) {
    const player = tokenUser(session.token);
    let rows;
    try {
      rows = await listWrites(box);
    } catch {
      rows = [...box.memory.values()];
    }
    return rows.filter((row) => REWARD_RPCS.has(row.rpc) && row.gameId === session.game && tokenUser(row.token) === player).length;
  }
  async function adoptLegacyWrites(box) {
    if (!useIndexedDb(box)) return;
    let rows;
    try {
      rows = await withStore(HUB_OUTBOX_DB, "readonly", (store) => requestDone(store.getAll()));
    } catch (error) {
      console.warn("hub-sdk: could not read the old outbox; its writes wait for the next init", error);
      return;
    }
    for (const row of rows) {
      if (!row || typeof row.key !== "string" || typeof row.token !== "string" || typeof row.rpc !== "string") continue;
      try {
        const moved = { rpc: row.rpc, body: row.body ?? {}, key: row.key, token: row.token, gameId: typeof row.gameId === "string" ? row.gameId : "" };
        await remember(box, moved);
        if (box.memory.has(rowId(moved))) continue;
        await withStore(HUB_OUTBOX_DB, "readwrite", (store) => {
          store.delete(row.key);
        });
      } catch (error) {
        console.warn(`hub-sdk: could not move old outbox row ${row.key}; left queued`, error);
      }
    }
  }
  var CLOSED_CODES = /* @__PURE__ */ new Set(["session_closed", "session_superseded"]);
  function deadSession(error) {
    if (!(error instanceof HubSdkError)) return false;
    if (CLOSED_CODES.has(error.code) || error.code === "unauthorized" || error.code === "not_game_session") return true;
    return error.code === "rpc_failed" && error.status === 401;
  }
  function saysOver(error) {
    return error instanceof HubSdkError && (CLOSED_CODES.has(error.code) || error.code === "not_game_session");
  }
  function expiredToken(error) {
    if (!(error instanceof HubSdkError)) return false;
    return error.code === "unauthorized" || error.code === "rpc_failed" && error.status === 401;
  }
  function refreshRefused(error) {
    if (!(error instanceof HubSdkError)) return false;
    if (error.status === 408 || error.status === 429) return false;
    if (error.status !== void 0) return error.status >= 400 && error.status < 500;
    return error.code === "auth_failed" || error.code === "bad_token" || error.code === "unauthorized";
  }
  function redeemUnanswered(error) {
    return !(error instanceof HubSdkError) || error.retryable;
  }
  var RETRY_CODES = /* @__PURE__ */ new Set(["rate_limited", "too_soon", "timeout", "maintenance", "missing_ticket_key", "missing_recovery_pepper"]);
  function finalRefusal(error) {
    if (!(error instanceof HubSdkError)) return false;
    if (error.status !== void 0 || error.code === "rpc_failed" || error.retryable) return false;
    return !deadSession(error) && !RETRY_CODES.has(error.code);
  }
  function rewardWaits(error) {
    const queued = error instanceof HubSdkError ? error.details?.queued : void 0;
    return typeof queued === "boolean" ? queued : !finalRefusal(error);
  }
  function fitsNextSession(row, error) {
    if (row.rpc !== "tickets.earn" || !(error instanceof HubSdkError) || error.code !== "session_ticket_cap") return false;
    return typeof row.body.amount === "number" && row.body.amount <= SESSION_TICKET_CAP;
  }
  async function forget(box, row) {
    const id = row.id ?? rowId(row);
    box.memory.delete(id);
    if (!useIndexedDb(box)) return !inBrowser.has(id);
    try {
      await withStore(HUB_OUTBOX_DB_SCOPED, "readwrite", (store) => {
        store.delete(id);
      });
      inBrowser.delete(id);
      return true;
    } catch (error) {
      warnStorage(error);
      return !inBrowser.has(id);
    }
  }
  var steadyMs = () => performance.now();
  function createLiveHubSdk(env, client) {
    const resolved = resolveHubEnv(env);
    const box = client.outbox ? { memory: client.outbox, durable: false } : BROWSER_OUTBOX;
    let active = null;
    const live = createLiveFeatures({
      resolved,
      active: () => active !== null,
      lost: () => lost !== null,
      ended: () => (lost ?? ended) !== null,
      arriving,
      sid: () => active?.sid ?? null,
      wearer: () => active && { playerId: active.playerId, game: active.game },
      verified: () => active !== null && isVerifiedVisit(active.game, active.ticket, resolved.session),
      call(id, body) {
        const session = active;
        if (!session) return Promise.reject(lost ? sessionEnded() : new HubSdkError("no_session", "There is no hub session"));
        return authed(session, (token) => client.rpc(id, body, { token }));
      },
      signedOut() {
        if (active) loseSession(active);
      },
      over: arrivingError
    });
    function sessionKey(game) {
      return `hub:${game}:session`;
    }
    let unstored = false;
    function readCached(game) {
      const raw = resolved.session.getItem(sessionKey(game));
      if (!raw) return unstored && active?.game === game ? active : null;
      try {
        const parsed = JSON.parse(raw);
        if (parsed.game !== game || !parsed.token || !parsed.playerId || !parsed.sid) return null;
        if (typeof parsed.ranked !== "boolean") return null;
        return {
          game,
          playerId: parsed.playerId,
          ranked: parsed.ranked,
          sid: parsed.sid,
          token: parsed.token,
          refreshToken: typeof parsed.refreshToken === "string" ? parsed.refreshToken : void 0,
          effects: flatEffects(parsed.effects),
          relics: asRelics(parsed.relics),
          otherRelics: otherRelicIds(parsed.otherRelics),
          ticket: typeof parsed.ticket === "string" ? parsed.ticket : void 0,
          ticketsCapLeft: typeof parsed.ticketsCapLeft === "number" ? parsed.ticketsCapLeft : 0
        };
      } catch {
        resolved.session.removeItem(sessionKey(game));
        return null;
      }
    }
    function tabIsOf({ sid }) {
      return GAME_IDS.every((game) => (readCached(game)?.sid ?? sid) === sid);
    }
    function forgetCached(session) {
      if (tabIsOf(session)) resolved.session.removeItem(sessionKey(session.game));
    }
    function take(session) {
      const before = lost ?? active;
      lost = before?.playerId === owner && session.playerId !== owner ? before : null;
      active = session;
      ended = null;
    }
    function writeCached(session, opened2 = false) {
      take(session);
      if (opened2 || tabIsOf(session)) {
        for (const game of GAME_IDS) resolved.session.removeItem(sessionKey(game));
        try {
          resolved.session.setItem(sessionKey(session.game), JSON.stringify(session));
        } catch {
        }
        unstored = resolved.session.getItem(sessionKey(session.game)) === null;
      }
      scheduleRenew(session);
    }
    function sessionInfo(session) {
      return {
        token: session.token,
        playerId: session.playerId,
        game: session.game,
        ranked: session.ranked,
        expiresAt: tokenExpiryMs(session.token)
      };
    }
    let shownItems;
    let shownGates;
    function itemIds2(value) {
      return Array.isArray(value) ? value.filter((id) => typeof id === "string" && id !== "" && !id.includes("/")) : [];
    }
    function readInventory(profile) {
      shownItems = void 0;
      shownGates = void 0;
      if (Array.isArray(profile.items)) shownItems = itemIds2(profile.items);
      if (!Array.isArray(profile.gates)) return;
      const gates = [];
      for (const row of profile.gates) {
        if (!row || typeof row !== "object" || Array.isArray(row)) continue;
        const gate = row;
        if (typeof gate.gateId !== "string" || !gate.gateId) continue;
        const target = typeof gate.target === "string" ? gate.target : null;
        gates.push({
          gateId: gate.gateId,
          unlocked: gate.unlocked === true,
          actionType: typeof gate.actionType === "string" ? gate.actionType : "",
          target: target && !target.includes("://") && !target.includes("/") ? target : null,
          lockedHintPool: typeof gate.lockedHintPool === "string" && gate.lockedHintPool ? gate.lockedHintPool : null
        });
      }
      shownGates = gates;
    }
    function withInventory(result) {
      if (shownItems) result.items = shownItems;
      if (shownGates) result.gates = shownGates;
      return result;
    }
    function profileOf(session, serverTime) {
      return {
        playerId: session.playerId,
        ranked: session.ranked,
        relics: [...session.relics],
        ...session.otherRelics?.length ? { otherRelics: [...session.otherRelics] } : {},
        effects: { ...session.effects },
        ticketsCapLeft: session.ticketsCapLeft,
        serverTime
      };
    }
    function standalone(serverTime) {
      active = null;
      clearRenew();
      clearResend();
      return {
        playerId: getOrCreateDeviceId(resolved.local),
        ranked: false,
        relics: [],
        effects: {},
        ticketsCapLeft: 0,
        serverTime
      };
    }
    function noteGrant(session, response) {
      if (!response || typeof response !== "object") return;
      const granted = response.granted;
      if (typeof granted !== "string") return;
      if (!isRelicId(granted)) {
        const other = otherRelicIds([granted]);
        if (!other.length || session.otherRelics?.includes(granted)) return;
        session.otherRelics = [...session.otherRelics ?? [], granted];
        writeCached(session);
        return;
      }
      if (session.relics.includes(granted)) return;
      session.relics.push(granted);
      writeCached(session);
    }
    function stillQueued(error) {
      if (!(error instanceof HubSdkError)) return error;
      return new HubSdkError(error.code, error.message, error.status, error.capLeft, error.sessionCapLeft, error.dailyCapLeft, { ...error.details, queued: true });
    }
    async function transmit(row, waited = false) {
      let response;
      try {
        response = await client.rpc(row.rpc, { ...row.body, key: row.key }, { token: row.token, needsAnswer: true });
      } catch (error) {
        if (finalRefusal(error) && !(waited && fitsNextSession(row, error)) && !await forget(box, row) && !REWARD_RPCS.has(row.rpc)) throw stillQueued(error);
        throw error;
      }
      await forget(box, row);
      if (active && row.gameId === active.game && row.rpc === "session.event" && tokenUser(row.token) === tokenUser(active.token)) noteGrant(active, response);
      return response;
    }
    async function rebind(row) {
      if (!active || row.gameId !== active.game || row.token === active.token) return row;
      const owner2 = tokenUser(row.token);
      if (!owner2 || owner2 !== tokenUser(active.token)) return row;
      const next = { ...row, token: active.token };
      await putWrite(box, next);
      return next;
    }
    async function overError(session, reward, queued) {
      const text = !queued ? "The hub session has ended; nothing was sent" : reward ? "The hub session has ended; the reward waits for the next one" : "The hub session has ended; an earlier try had no answer and is checked in the next one";
      const details = reward ? { queued, waiting: await waitingRewards(box, session) } : { queued };
      return new HubSdkError("session_closed", text, void 0, void 0, void 0, void 0, details);
    }
    async function sendOnce(session, rpc, key, body) {
      const reward = REWARD_RPCS.has(rpc);
      const write = { rpc, body, key, token: session.token, gameId: session.game };
      const over = active !== session || live.isOver();
      if (over && !reward && !await readWrite(box, rowId(write))) throw await overError(session, false, inBrowser.has(rowId(write)));
      const { row, known: known2 } = await remember(box, write);
      if (over && (!known2 || active !== session)) throw await overError(session, reward, true);
      try {
        return await withToken(session, async () => transmit(await rebind(row)));
      } catch (error) {
        if (active === session && saysOver(error)) void live.closed();
        if (!saysOver(error) && !(over && !finalRefusal(error))) throw error;
        const queued = reward || known2 || !await forget(box, row);
        throw await overError(session, reward, queued);
      }
    }
    function dropActive() {
      if (active) forgetCached(active);
      active = null;
      shownItems = void 0;
      shownGates = void 0;
      clearRenew();
      clearResend();
    }
    function loseSession(session) {
      dropActive();
      ended = session;
      lost = session.playerId === owner ? session : null;
    }
    function settle(playerId) {
      if (active?.playerId !== playerId) return;
      owner = playerId;
      lost = null;
    }
    let refreshing = null;
    function refreshShared(refreshToken) {
      if (refreshing && refreshing.refreshToken === refreshToken) return refreshing.promise;
      if (!client.sessionRefresh) return Promise.reject(new HubSdkError("auth_failed", "Session refresh is unavailable"));
      const promise = client.sessionRefresh(refreshToken).finally(() => {
        if (refreshing && refreshing.promise === promise) refreshing = null;
      });
      refreshing = { refreshToken, promise };
      return promise;
    }
    function newerSession({ game, playerId }, staleToken) {
      return [active, readCached(game)].find((other) => other?.game === game && other.playerId === playerId && other.token !== staleToken) ?? null;
    }
    let lost = null;
    let owner = null;
    let ended = null;
    const beforeExit = /* @__PURE__ */ new Set();
    const REFRESH_AHEAD_MS = 3e5;
    const RENEW_TIMER_AHEAD_MS = 6e5;
    let renewTimer = null;
    let resendTimer = null;
    let resendDue = null;
    let hubAhead = null;
    function hubClock(value) {
      const serverTime = clockMs(value);
      if (serverTime) hubAhead = serverTime - steadyMs();
      return serverTime;
    }
    function clearRenew() {
      if (renewTimer !== null) clearTimeout(renewTimer);
      renewTimer = null;
    }
    function clearResend() {
      if (resendTimer !== null) clearTimeout(resendTimer);
      resendTimer = null;
      resendDue = null;
    }
    function holdResend() {
      const due = resendDue;
      clearResend();
      return () => {
        if (due && !resendDue && active?.sid === due.sid) scheduleResend(active, due.at - steadyMs());
      };
    }
    function scheduleResend(session, waitMs) {
      clearResend();
      if (waitMs > LONGEST_RETRY_MS || typeof setTimeout !== "function") return;
      resendDue = { sid: session.sid, at: steadyMs() + waitMs };
      resendTimer = setTimeout(() => {
        clearResend();
        if (active === session && !live.isOver()) void drain(session.game, true).catch((error) => warnRow("waiting rewards were not sent", error));
      }, Math.max(0, waitMs) + 1e3);
      resendTimer.unref?.();
    }
    async function resendAt(session, retryAt) {
      if (hubAhead === null) {
        const nth = inits;
        const profile = await withToken(session, (token) => client.rpc("profile.get", {}, { token })).catch(() => null);
        hubClock(profile?.serverTime);
        if (nth !== inits || active !== session) return;
      }
      scheduleResend(session, retryAt - (hubAhead ?? resolved.now() - steadyMs()) - steadyMs());
    }
    function scheduleRenew(session) {
      clearRenew();
      const expiresAt = tokenExpiryMs(session.token);
      if (!expiresAt || !session.refreshToken || !client.sessionRefresh || typeof setTimeout !== "function") return;
      const delay = expiresAt - RENEW_TIMER_AHEAD_MS - resolved.now();
      if (delay < 0) return;
      renewTimer = setTimeout(() => {
        renewTimer = null;
        if (active === session) void renew(session, session.token, false).catch(() => void 0);
      }, delay);
      renewTimer.unref?.();
    }
    async function renew(session, staleToken, expired) {
      if (session.token !== staleToken) return true;
      if (!session.refreshToken || !client.sessionRefresh) return false;
      let fresh;
      try {
        fresh = await refreshShared(session.refreshToken);
      } catch (error) {
        if (session.token !== staleToken) return true;
        if (!refreshRefused(error)) return false;
        const newer = newerSession(session, staleToken);
        if (newer) {
          session.token = newer.token;
          session.refreshToken = newer.refreshToken ?? session.refreshToken;
          if (active === session) writeCached(session);
          return true;
        }
        if (!expired) return false;
        if (active === session) {
          loseSession(session);
          live.end("signed_out", false);
        }
        throw sessionEnded();
      }
      if (session.token === staleToken) {
        session.token = fresh.token;
        session.refreshToken = fresh.refreshToken || session.refreshToken;
        if (active === session) writeCached(session);
      }
      return true;
    }
    async function withToken(session, run) {
      const expiresAt = tokenExpiryMs(session.token);
      if (expiresAt && expiresAt - resolved.now() <= REFRESH_AHEAD_MS) {
        await renew(session, session.token, expiresAt <= resolved.now());
      }
      const token = session.token;
      try {
        return await run(token);
      } catch (error) {
        if (!expiredToken(error)) throw error;
        if (!await renew(session, token, true)) throw error;
        return run(session.token);
      }
    }
    async function authed(session, run) {
      try {
        return await withToken(session, run);
      } catch (error) {
        if (active === session && saysOver(error)) live.look();
        throw error;
      }
    }
    function sessionEnded() {
      return new HubSdkError("session_closed", "The hub session has ended; re-enter from the hub to keep saving");
    }
    function runBeforeExit() {
      for (const callback of [...beforeExit]) {
        try {
          callback();
        } catch (error) {
          console.warn("hub-sdk: a before-exit callback failed", error);
        }
      }
    }
    function arriving() {
      return lost !== null && active !== null;
    }
    function arrivingError() {
      const { code, message } = sessionEnded();
      return new HubSdkError(code, message, void 0, void 0, void 0, void 0, { arriving: true });
    }
    function saveSession() {
      if (arriving()) throw arrivingError();
      if (lost) throw sessionEnded();
      return active;
    }
    function warnRow(what, error) {
      if (error instanceof HubSdkError) return;
      console.warn(`hub-sdk: ${what}; left queued`, error);
    }
    async function drain(game, midVisit = false) {
      let retryAt = 0;
      let gave = null;
      let gaveTo = null;
      const note = (row, answer) => {
        const { granted, granted_items: items, relic_granted: relic } = answer ?? {};
        const named = itemIds2(items);
        const given = typeof granted === "string" || relic === true || named.length > 0;
        const user = tokenUser(row.token);
        if (!given || !active || user !== tokenUser(active.token)) return;
        gave = [...gaveTo === user ? gave ?? [] : [], ...named];
        gaveTo = user;
      };
      await adoptLegacyWrites(box);
      let rows;
      try {
        rows = await listWrites(box);
      } catch (error) {
        console.warn("hub-sdk: could not read the outbox; queued writes wait for the next init", error);
        rows = [...box.memory.values()];
      }
      let deadToken = null;
      let timedOut = false;
      for (const queued of rows) {
        if (timedOut) break;
        const own = typeof queued.gameId === "string" && canonicalGameId(queued.gameId) === game;
        const over = live.isOver() ? active ?? ended : null;
        if (own && over && tokenUser(queued.token) === tokenUser(over.token)) continue;
        if (!own) {
          const expiresAt = tokenExpiryMs(queued.token);
          if (expiresAt && expiresAt <= resolved.now()) continue;
        }
        let row = queued;
        const session = active;
        let mine = false;
        try {
          if (own) row = await rebind(queued);
          if (deadToken !== null && row.token === deadToken) continue;
          mine = own && row.token === session?.token;
          if (own && session && row.token === session.token) note(row, await withToken(session, async () => transmit(await rebind(row), true)));
          else note(row, await transmit(row, true));
        } catch (error) {
          if (mine && session && deadSession(error)) {
            deadToken = session.token;
            if (active === session && !await live.explain() && active === session) {
              if (!midVisit) loseSession(session);
              live.end("closed", midVisit);
            }
            continue;
          }
          if (error instanceof HubSdkError) {
            note(row, error.details);
            if (error.code === "timeout") timedOut = true;
            if (error.code === "too_soon" && mine && active === session) retryAt = Math.max(retryAt, error.retryAt ?? 0);
          }
          warnRow(`outbox row ${queued.key} failed`, error);
        }
      }
      return { retryAt, gave: !active || gaveTo !== tokenUser(active.token) ? null : gave, silent: timedOut };
    }
    async function readAgain(named, silent, first) {
      const session = active;
      if (!session) return [];
      const since = live.asking();
      const profile = silent ? null : await client.rpc("profile.get", {}, { token: session.token }).catch(() => null);
      const news = (look) => look?.length ? look.filter((id) => named.includes(id) || first?.length && !first.includes(id)) : [...new Set(named)];
      const moved = () => active?.playerId === session.playerId && active.game === session.game ? news(itemIds2(profile?.items)) : [];
      if (active !== session) return moved();
      const [items, gates] = [shownItems, shownGates];
      if (profile) {
        hubClock(profile.serverTime);
        live.read(profile, since);
        if (active !== session) return moved();
        session.relics = [.../* @__PURE__ */ new Set([...session.relics, ...asRelics(profile.relics)])];
        session.otherRelics = [.../* @__PURE__ */ new Set([...session.otherRelics ?? [], ...otherRelicIds(profile.relics)])];
        readInventory(profile);
        if (!shownGates?.length) shownGates = gates;
        writeCached(session);
        if (shownItems?.length) return news(shownItems);
      }
      shownItems = items?.length ? [.../* @__PURE__ */ new Set([...items, ...named])] : items;
      return news(void 0);
    }
    let inits = 0;
    const running = /* @__PURE__ */ new Set();
    const brought = /* @__PURE__ */ new Map();
    function newsFor(nth, playerId, found) {
      const { now, told } = brought.get(playerId) ?? { now: /* @__PURE__ */ new Set(), told: /* @__PURE__ */ new Set() };
      brought.set(playerId, { now, told });
      for (const id of found) if (!told.has(id)) now.add(id);
      if ([...running].some((other) => other > nth)) return [];
      const mine = [...now];
      now.clear();
      for (const id of mine) told.add(id);
      return mine;
    }
    function throughWith(nth) {
      running.delete(nth);
      if (!running.size) for (const { told } of brought.values()) told.clear();
    }
    let redeems = 0;
    let opened = 0;
    async function rememberAuth(game, auth, ticket, nth) {
      const vars = sessionVarsFromToken(auth.token);
      let relics = [];
      let otherRelics = [];
      let effects = {};
      let ticketsCapLeft = 0;
      let playerId = auth.userId;
      let ranked = vars.ranked === "1";
      let serverTime = 0;
      let seen = null;
      const since = live.asking();
      try {
        const profile = await client.rpc("profile.get", {}, { token: auth.token });
        relics = asRelics(profile.relics);
        otherRelics = otherRelicIds(profile.relics);
        effects = flatEffects(profile.effects);
        seen = profile;
        if (typeof profile.ticketsCapLeft === "number") ticketsCapLeft = profile.ticketsCapLeft;
        if (profile.playerId) playerId = profile.playerId;
        if (profile.ranked === true) ranked = true;
        serverTime = hubClock(profile.serverTime);
      } catch {
      }
      if (!vars.sid || nth < opened) return serverTime;
      opened = nth;
      live.forget();
      readInventory(seen ?? {});
      writeCached({
        game,
        playerId,
        ranked,
        sid: vars.sid,
        token: auth.token,
        refreshToken: auth.refreshToken || void 0,
        effects,
        relics,
        otherRelics,
        ticketsCapLeft,
        ticket
      }, true);
      if (seen) live.read(seen, since);
      if (active) live.opened();
      return serverTime;
    }
    async function redeemCustom(game, ticket) {
      const authenticateCustom = client.authenticateCustom;
      if (!authenticateCustom) throw new HubSdkError("auth_failed", "Custom authentication is unavailable");
      const nth = redeems += 1;
      let auth;
      try {
        auth = await authenticateCustom(`t:${ticket}`, false, { game });
      } catch (error) {
        if (redeemUnanswered(error) && nth === redeems && !readTicketParam(resolved.readHash())) {
          resolved.writeHash(withTicketParam(resolved.readHash(), ticket));
        }
        throw error;
      }
      const serverTime = await rememberAuth(game, auth, ticket, nth);
      return { token: auth.token, refreshToken: auth.refreshToken, serverTime };
    }
    function resumesSession(game, ticket, error) {
      if (redeemUnanswered(error)) return false;
      const cached = readCached(game);
      if (!cached) return false;
      return error.code === "ticket_used" || cached.ticket === ticket;
    }
    function takeTicket(game) {
      const arrived = resolved.readHash();
      const { kind } = beginHubVisit(game, visitEnvOf(env, { ...resolved, readHash: () => arrived }));
      const hash = resolved.readHash();
      const ticket = readTicketParam(arrived);
      if (ticket !== null) resolved.writeHash(stripTicketParam(hash));
      return kind === "refused" ? null : ticket;
    }
    async function load(game, nth) {
      const token = takeTicket(game);
      let serverTime = 0;
      shownItems = void 0;
      shownGates = void 0;
      if (lost?.game !== game) lost = null;
      if (ended?.game !== game) ended = null;
      let refused = null;
      if (token) {
        try {
          serverTime = (await redeemCustom(game, token)).serverTime;
        } catch (error) {
          if (!resumesSession(game, token, error)) throw error;
          refused = error;
        }
        if (!refused && !active) throw new HubSdkError("ticket_invalid", "Redeem did not return a session");
      }
      if (!token || refused) {
        const cached = readCached(game);
        if (!cached) {
          active = null;
          if (lost ?? ended) live.stillEnded();
        } else {
          let since = 0;
          const loadProfile = (sessionToken) => {
            since = live.asking();
            return client.rpc("profile.get", {}, { token: sessionToken });
          };
          let profile = null;
          let dead = false;
          let current = cached;
          const replaced = () => active !== current && readCached(game)?.sid !== current.sid;
          const leaveOther = () => {
            if (active?.sid !== current.sid) live.forget();
          };
          const retryProfile = async () => {
            try {
              profile = await loadProfile(current.token);
            } catch (retryError) {
              dead = deadSession(retryError);
            }
          };
          try {
            profile = await loadProfile(current.token);
          } catch (error) {
            if (expiredToken(error) && current.refreshToken && client.sessionRefresh) {
              const staleToken = current.token;
              try {
                const fresh = await refreshShared(current.refreshToken);
                if (!replaced()) {
                  current.token = fresh.token;
                  current.refreshToken = fresh.refreshToken || current.refreshToken;
                  leaveOther();
                  writeCached(current);
                  await retryProfile();
                }
              } catch (refreshError) {
                const newer = refreshRefused(refreshError) ? newerSession(current, staleToken) : null;
                if (newer) {
                  current = newer;
                  await retryProfile();
                } else {
                  dead = refreshRefused(refreshError);
                }
              }
            } else {
              dead = deadSession(error);
            }
          }
          if (replaced()) {
          } else if (dead) {
            forgetCached(current);
            loseSession(current);
            live.end("signed_out", false);
          } else if (profile) {
            const loaded = profile;
            current.relics = asRelics(loaded.relics);
            current.otherRelics = otherRelicIds(loaded.relics);
            readInventory(loaded);
            if (loaded.playerId) current.playerId = loaded.playerId;
            if (typeof loaded.ticketsCapLeft === "number") current.ticketsCapLeft = loaded.ticketsCapLeft;
            serverTime = hubClock(loaded.serverTime);
            leaveOther();
            writeCached(current);
            live.read(loaded, since);
          } else {
            leaveOther();
            take(current);
            scheduleRenew(current);
          }
        }
      }
      if (refused && !active) throw refused;
      if (active) live.opened();
      const first = shownItems;
      const { retryAt, gave, silent } = await drain(game);
      const found = gave ? await readAgain(gave, silent, first) : [];
      if (!active) return standalone(serverTime);
      if (retryAt) void resendAt(active, retryAt);
      const result = live.decorate(withInventory(profileOf(active, serverTime)));
      const waiting = await waitingRewards(box, active);
      const newItems = newsFor(nth, result.playerId, found);
      if (newItems.length) result.newItems = newItems;
      const missing2 = result.items?.length ? newItems.filter((id) => !result.items.includes(id)) : [];
      if (missing2.length) result.items = [...result.items, ...missing2];
      if (waiting) result.waiting = waiting;
      return result;
    }
    return {
      async redeemTicket({ game: gameId }) {
        const game = canonicalGameId(gameId);
        if (!game) throw new HubSdkError("bad_game", `Unknown game "${gameId}"`);
        const ticket = takeTicket(game);
        if (!ticket) throw new HubSdkError("ticket_invalid", "Missing ticket");
        const answer = await redeemCustom(game, ticket);
        if (active?.token === answer.token) settle(active.playerId);
        return answer;
      },
      async init(gameId) {
        const game = canonicalGameId(gameId);
        if (!game) throw new HubSdkError("bad_game", `Unknown game "${gameId}"`);
        const nth = inits += 1;
        running.add(nth);
        const loaded = live.begin();
        const sendAgain = holdResend();
        try {
          const result = await load(game, nth);
          settle(result.playerId);
          return result;
        } finally {
          throughWith(nth);
          loaded();
          sendAgain();
        }
      },
      async reportEvent(eventId, data, key, opts) {
        if (!key) throw new HubSdkError("bad_key", "Idempotency key is required");
        if (!data || typeof data !== "object" || Array.isArray(data)) {
          throw new HubSdkError("bad_event", "Event data must be an object");
        }
        const session = lost ?? active;
        if (!session) return {};
        const body = { eventId, data };
        if (opts?.godMode === true) body.godMode = true;
        const result = await sendOnce(session, "session.event", key, body);
        const answer = result && typeof result === "object" ? result : {};
        const out = {};
        if (typeof answer.granted === "string") {
          if (isRelicId(answer.granted)) out.granted = answer.granted;
          else {
            const [other] = otherRelicIds([answer.granted]);
            if (other) out.grantedOther = other;
          }
        }
        if (typeof answer.tickets === "number" && Number.isSafeInteger(answer.tickets) && answer.tickets >= 0) out.tickets = answer.tickets;
        if (Array.isArray(answer.granted_items)) {
          out.granted_items = answer.granted_items.filter((item) => typeof item === "string" && item.length > 0);
        }
        return out;
      },
      async submitScore(boardId, value, meta) {
        if (!isBoardId(boardId)) throw new HubSdkError("bad_board", `Unknown board "${boardId}"`);
        if (!Number.isFinite(value) || value < 0) throw new HubSdkError("bad_score", "Score must be a non-negative number");
        if (arriving()) throw arrivingError();
        if (!active) return;
        const godMode = meta?.godMode === true;
        return authed(active, (token) => client.rpc("score.submit", { boardId, value, meta: meta ?? {}, godMode }, { token }));
      },
      getSession() {
        return active ? sessionInfo(active) : null;
      },
      async refreshSession() {
        if (!active) return null;
        const session = active;
        const expiresAt = tokenExpiryMs(session.token);
        if (!expiresAt || expiresAt - resolved.now() > 3e5) return sessionInfo(session);
        if (!client.sessionRefresh || !session.refreshToken) return sessionInfo(session);
        const staleToken = session.token;
        let fresh;
        try {
          fresh = await refreshShared(session.refreshToken);
        } catch (error) {
          const newer = active === session ? newerSession(session, staleToken) : active;
          if (newer) return sessionInfo(newer);
          throw error;
        }
        if (active !== session) return active ? sessionInfo(active) : null;
        if (session.token !== staleToken) return sessionInfo(session);
        session.token = fresh.token;
        session.refreshToken = fresh.refreshToken;
        writeCached(session);
        return sessionInfo(session);
      },
      async getLeaderboard(boardId, opts) {
        if (!isBoardId(boardId)) throw new HubSdkError("bad_board", `Unknown board "${boardId}"`);
        const variant = opts?.variant ?? "";
        if (!active) return { boardId, variant, order: BOARD_ORDER[boardId] === "asc" ? "asc" : "desc", rows: [], me: null };
        const body = { boardId };
        if (opts?.variant !== void 0) body.variant = opts.variant;
        if (opts?.limit !== void 0) body.limit = opts.limit;
        return authed(active, (token) => client.rpc("leaderboard.top", body, { token }));
      },
      async loadSave() {
        const session = saveSession();
        if (!session) return { ...EMPTY_SAVE };
        return readSaveResult(await authed(session, (token) => client.rpc("save.get", {}, { token })));
      },
      async writeSave(data, opts) {
        encodeSave(data);
        const session = saveSession();
        if (!session) return { ...EMPTY_SAVE };
        const body = typeof opts?.ifVersion === "string" ? { data, ifVersion: opts.ifVersion } : { data };
        return readSaveResult(await authed(session, (token) => client.rpc("save.put", body, opts?.keepalive ? { token, keepalive: true } : { token })));
      },
      async feedbackAccess() {
        if (!active) return { ok: false, reason: "standalone" };
        try {
          const result = await authed(active, (token) => client.rpc("feedback.can", {}, { token }));
          return { ok: true, username: result.username };
        } catch (error) {
          if (error instanceof HubSdkError && error.code !== "rpc_failed") return { ok: false, reason: error.code };
          return { ok: false, reason: "offline" };
        }
      },
      async submitFeedback(input) {
        if (!active) throw new HubSdkError("standalone", "Feedback needs a hub session");
        const result = await authed(active, (token) => client.rpc("feedback.submit", input, { token, timeoutMs: 0 }));
        return { id: result.id };
      },
      async earnTickets(amount, reason, key, opts) {
        if (!key) throw new HubSdkError("bad_key", "Idempotency key is required");
        if (!Number.isFinite(amount) || amount <= 0) throw new HubSdkError("bad_amount", "Ticket amount must be positive");
        if (!reason) throw new HubSdkError("bad_reason", "A reason is required");
        const session = lost ?? active;
        if (!session) return { ...NO_SESSION_EARN };
        const body = { amount: Math.floor(amount), reason };
        if (opts?.godMode === true) body.godMode = true;
        return sendOnce(session, "tickets.earn", key, body);
      },
      async exchange(tickets, key) {
        if (!key) throw new HubSdkError("bad_key", "Idempotency key is required");
        if (!Number.isFinite(tickets) || tickets <= 0) {
          throw new HubSdkError("bad_amount", "Exchange amount must be positive");
        }
        const session = lost ?? active;
        if (!session) return { verse: 0, ticketsLeft: 0, balance: 0, receiptId: "noop", verseCapLeft: 0 };
        return sendOnce(session, "tickets.exchange", key, { tickets: Math.floor(tickets) });
      },
      async spendTickets(shopId, itemId, packs, key) {
        if (!key) throw new HubSdkError("bad_key", "Idempotency key is required");
        if (!shopId || !itemId) throw new HubSdkError("unknown_item", "Unknown item");
        if (!Number.isFinite(packs) || packs <= 0 || Math.floor(packs) !== packs) {
          throw new HubSdkError("bad_amount", "Quantity must be a positive integer");
        }
        const packsOut = Math.floor(packs);
        const session = lost ?? active;
        if (!session) return { shop_id: shopId, item_id: itemId, packs: packsOut, units: packsOut, spent: 0, balance: 0 };
        return sendOnce(session, "tickets.spend", key, {
          game: session.game,
          shop_id: shopId,
          item_id: itemId,
          packs: packsOut
        });
      },
      async sellItem(shopId, itemId, packs, key) {
        if (!key) throw new HubSdkError("bad_key", "Idempotency key is required");
        if (!shopId || !itemId) throw new HubSdkError("unknown_item", "Unknown item");
        if (!Number.isFinite(packs) || packs <= 0 || Math.floor(packs) !== packs) {
          throw new HubSdkError("bad_amount", "Quantity must be a positive integer");
        }
        const packsOut = Math.floor(packs);
        const session = lost ?? active;
        if (!session) return { shop_id: shopId, item_id: itemId, packs: packsOut, units: packsOut, credited: 0, balance: 0 };
        return sendOnce(session, "tickets.sell", key, {
          game: session.game,
          shop_id: shopId,
          item_id: itemId,
          packs: packsOut
        });
      },
      async getTicketBalance() {
        if (lost) throw sessionEnded();
        if (!active) return { balance: 0, sessionCapLeft: 0, dailyCapLeft: 0, serverTime: 0 };
        const session = active;
        const body = await authed(session, (token) => client.rpc("tickets.balance", { game: session.game }, { token }));
        return {
          balance: typeof body.balance === "number" ? body.balance : 0,
          sessionCapLeft: typeof body.sessionCapLeft === "number" ? body.sessionCapLeft : 0,
          dailyCapLeft: typeof body.dailyCapLeft === "number" ? body.dailyCapLeft : 0,
          serverTime: clockMs(body.serverTime)
        };
      },
      ...live.members,
      signIn(gameId, opts) {
        const game = canonicalGameId(gameId);
        if (!game) throw new HubSdkError("bad_game", `Unknown game "${gameId}"`);
        if (active) runBeforeExit();
        resolved.clearBeforeUnload();
        resolved.releasePointer();
        goSignIn(game, opts ?? {}, visitEnvOf(env, resolved), resolved.assign);
      },
      onBeforeExit(callback) {
        beforeExit.add(callback);
        return () => {
          beforeExit.delete(callback);
        };
      },
      exit(reason) {
        const game = (active ?? ended ?? lost)?.game;
        if (!game) return;
        if (active) {
          runBeforeExit();
        }
        const token = active?.token;
        if (active) forgetCached(active);
        active = null;
        lost = null;
        ended = null;
        clearRenew();
        clearResend();
        live.stop();
        resolved.clearBeforeUnload();
        resolved.releasePointer();
        if (token) void client.rpc("session.close", { reason: reason ?? "" }, { token, keepalive: true }).catch(() => void 0);
        const base = resolved.hubUrl.replace(/\/$/, "");
        resolved.assign(`${base}/#from=${game}`);
      }
    };
  }

  // packages/hub-sdk/src/createHubSdk.ts
  function isNobuVariant(value) {
    return Object.prototype.hasOwnProperty.call(NOBU_TRIAL_FLOOR_MS, value);
  }
  function dayKey(now) {
    return new Date(now).toISOString().slice(0, 10);
  }
  function stable2(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
    if (Array.isArray(value)) return `[${value.map((item) => stable2(item)).join(",")}]`;
    const obj = value;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stable2(obj[key])}`).join(",")}}`;
  }
  async function sha256(text) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    const bytes = new Uint8Array(digest);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i] ?? 0);
    return btoa(binary);
  }
  function createHubSdk(env = {}) {
    if (!env.useMock && (env.client || env.serverUrl != null)) {
      const client = env.client ?? createNakamaClient({
        serverUrl: env.serverUrl ?? "",
        serverKey: env.serverKey ?? LOCAL_NAKAMA.serverKey,
        requestTimeoutMs: env.requestTimeoutMs
      });
      return createLiveHubSdk(env, client);
    }
    return createMockHubSdk(env);
  }
  function createMockHubSdk(env) {
    const resolved = resolveHubEnv(env);
    let active = null;
    function sessionKey(game) {
      return `hub:${game}:session`;
    }
    function spentKey() {
      return "hub:spent-jti";
    }
    function spentSet() {
      const raw = resolved.session.getItem(spentKey());
      if (!raw) return /* @__PURE__ */ new Set();
      try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return /* @__PURE__ */ new Set();
        return new Set(parsed.filter((item) => typeof item === "string"));
      } catch {
        return /* @__PURE__ */ new Set();
      }
    }
    function markSpent(jti) {
      const next = [...spentSet(), jti].slice(-64);
      resolved.session.setItem(spentKey(), JSON.stringify(next));
    }
    function readRelics() {
      const raw = resolved.local.getItem("hub:relics");
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((item) => typeof item === "string" && isRelicId(item));
      } catch {
        return [];
      }
    }
    function writeRelics(relics) {
      resolved.local.setItem("hub:relics", JSON.stringify(relics));
    }
    function ticketsKey(game) {
      return `hub:tickets:${game}`;
    }
    function bucketNow() {
      return env.serverNow ? env.serverNow() : resolved.now();
    }
    function earnKey(game) {
      return `hub:earn:${game}:${dayKey(bucketNow())}`;
    }
    function verseDayKey(game) {
      return `hub:verseDay:${game}:${dayKey(bucketNow())}`;
    }
    function capLeft(game) {
      return Math.max(0, MOCK_TICKET_EARN_CAP - readNumber(resolved.local, earnKey(game)));
    }
    function sessionCreditKey(sid) {
      return `hub:sessionCredit:${sid}`;
    }
    function creditRooms(session) {
      const sessionEarned = readNumber(resolved.session, sessionCreditKey(session.sid));
      return {
        sessionRoom: Math.max(0, MOCK_SESSION_CAP - sessionEarned),
        dailyRoom: capLeft(session.game)
      };
    }
    function rejectCap(code, left) {
      throw new HubSdkError(code, code, void 0, left);
    }
    function applyCredit(session, amount) {
      const rooms = creditRooms(session);
      if (amount > rooms.sessionRoom) rejectCap("session_ticket_cap", rooms.sessionRoom);
      if (amount > rooms.dailyRoom) rejectCap("daily_ticket_cap", rooms.dailyRoom);
      writeNumber(resolved.local, earnKey(session.game), readNumber(resolved.local, earnKey(session.game)) + amount);
      writeNumber(
        resolved.session,
        sessionCreditKey(session.sid),
        readNumber(resolved.session, sessionCreditKey(session.sid)) + amount
      );
      const balance = readNumber(resolved.local, ticketsKey(session.game)) + amount;
      writeNumber(resolved.local, ticketsKey(session.game), balance);
      return balance;
    }
    function refuseShop(session) {
      if (session.game === SERVER_ONLY_GAME) throw new HubSdkError("server_only", "This shop is run by the game's server");
      throw new HubSdkError("unknown_item", "Unknown item");
    }
    function readSave(session) {
      const raw = resolved.local.getItem(`hub:save:${session.playerId}:${session.game}`);
      if (raw === null) return { ...EMPTY_SAVE };
      try {
        const stored = JSON.parse(raw);
        return { data: stored.data, updatedAt: stored.updatedAt, version: stored.version ?? "mock-0" };
      } catch {
        return { ...EMPTY_SAVE };
      }
    }
    function profile(session) {
      return {
        playerId: session.playerId,
        ranked: session.ranked,
        relics: readRelics(),
        effects: { ...session.effects },
        ticketsCapLeft: capLeft(session.game),
        serverTime: bucketNow()
      };
    }
    function standaloneProfile() {
      return {
        playerId: getOrCreateDeviceId(resolved.local),
        ranked: false,
        relics: [],
        effects: {},
        ticketsCapLeft: 0,
        serverTime: bucketNow()
      };
    }
    function openSession(claims) {
      for (const game of GAME_IDS) resolved.session.removeItem(sessionKey(game));
      const session = {
        game: claims.game,
        playerId: claims.playerId,
        ranked: claims.ranked,
        sid: crypto.randomUUID(),
        ticketJti: claims.jti,
        effects: {}
      };
      resolved.session.setItem(sessionKey(claims.game), JSON.stringify(session));
      active = session;
      return session;
    }
    function mockSessionInfo() {
      if (!active) return null;
      return {
        token: `mock.${active.playerId}`,
        playerId: active.playerId,
        game: active.game,
        ranked: active.ranked,
        expiresAt: resolved.now() + 72e5
      };
    }
    async function withIdem(playerId, key, rpc, body, run) {
      if (!key) throw new HubSdkError("bad_key", "Idempotency key is required");
      const hash = await sha256(`${rpc}:${body}`);
      const storageKey = `hub:idem:${playerId}:${key}`;
      const existing = resolved.local.getItem(storageKey);
      if (existing) {
        const rec = JSON.parse(existing);
        if (rec.rpc !== rpc || rec.hash !== hash) {
          throw new HubSdkError("idempotency_mismatch", "Idempotency key was reused with a different request");
        }
        return rec.response;
      }
      const response = run();
      resolved.local.setItem(storageKey, JSON.stringify({ rpc, hash, response }));
      return response;
    }
    const beforeExit = /* @__PURE__ */ new Set();
    async function redeem(game, token) {
      const claims = await verifyMockTicket(token);
      if (!claims) throw new HubSdkError("ticket_invalid", "Ticket signature or payload is not valid");
      if (claims.exp * 1e3 <= resolved.now()) throw new HubSdkError("ticket_expired", "Ticket expired");
      if (claims.game !== game) throw new HubSdkError("ticket_game", "Ticket is for a different game");
      if (spentSet().has(claims.jti)) throw new HubSdkError("ticket_used", "Ticket was already redeemed");
      markSpent(claims.jti);
      return openSession(claims);
    }
    return {
      async redeemTicket({ game: gameId }) {
        const game = canonicalGameId(gameId);
        if (!game) throw new HubSdkError("bad_game", `Unknown game "${gameId}"`);
        const token = readTicketParam(resolved.readHash());
        resolved.writeHash(stripTicketParam(resolved.readHash()));
        if (!token) throw new HubSdkError("ticket_invalid", "Missing ticket");
        const session = await redeem(game, token);
        return { token: `mock.${session.playerId}`, refreshToken: `mock-refresh.${session.playerId}` };
      },
      async init(gameId) {
        const game = canonicalGameId(gameId);
        if (!game) throw new HubSdkError("bad_game", `Unknown game "${gameId}"`);
        const token = readTicketParam(resolved.readHash());
        let refused = null;
        if (token) {
          resolved.writeHash(stripTicketParam(resolved.readHash()));
          try {
            return profile(await redeem(game, token));
          } catch (error) {
            if (!(error instanceof HubSdkError) || error.code !== "ticket_used") throw error;
            refused = error;
          }
        }
        const saved = resolved.session.getItem(sessionKey(game));
        if (saved) {
          try {
            const session = JSON.parse(saved);
            if (session.game === game && session.playerId) {
              active = session;
              return profile(session);
            }
          } catch {
            resolved.session.removeItem(sessionKey(game));
          }
        }
        if (refused) throw refused;
        active = null;
        return standaloneProfile();
      },
      async reportEvent(eventId, data, key) {
        if (!key) throw new HubSdkError("bad_key", "Idempotency key is required");
        if (!data || typeof data !== "object") throw new HubSdkError("bad_event", "Event data must be an object");
        if (!active) return {};
        const session = active;
        if (session.game === SERVER_ONLY_GAME) throw new HubSdkError("server_reason", "This game's events are granted by its server");
        return withIdem(session.playerId, key, "session.event", stable2({ eventId, data }), () => {
          const relic = relicForEvent(session.game, eventId, data);
          if (!relic) return {};
          const owned = readRelics();
          if (owned.includes(relic)) return {};
          writeRelics([...owned, relic]);
          return { granted: relic };
        });
      },
      async submitScore(boardId, value, meta) {
        if (!isBoardId(boardId)) throw new HubSdkError("bad_board", `Unknown board "${boardId}"`);
        if (!Number.isFinite(value) || value < 0) throw new HubSdkError("bad_score", "Score must be a non-negative number");
        if (!active) return;
        const metaObj = meta && typeof meta === "object" ? meta : {};
        if (boardId === "meta" || BOARD_ORDER[boardId] === "incr") return { accepted: false, reason: "server_board" };
        if (!active.ranked && active.game === "sproto") return { accepted: false, reason: "unranked" };
        if (metaObj.godMode === true) return { accepted: false, reason: "god_mode" };
        let variant = "";
        if (boardId === "hpos10i_act_time" && active.game === "hpos10i") {
          if (metaObj.zone !== HPOS_ACT_TIME.zone || metaObj.act !== HPOS_ACT_TIME.act) throw new HubSdkError("bad_variant", "Unknown act");
          if (value < HPOS_ACT_TIME.least || value > HPOS_ACT_TIME.most) throw new HubSdkError("implausible_score", "Time is out of bounds");
          if (!active.ranked) variant = "open";
        }
        if (boardId === "nobu_trial_time") {
          variant = String(metaObj.level ?? "");
          if (!isNobuVariant(variant)) throw new HubSdkError("bad_variant", "Unknown level");
          const floor = NOBU_TRIAL_FLOOR_MS[variant];
          if (!Number.isInteger(value)) throw new HubSdkError("bad_score", "Time must be integer milliseconds");
          if (value < floor || value > NOBU_TRIAL_CEIL_MS) throw new HubSdkError("implausible_score", "Time is out of bounds");
        }
        const storageKey = `hub:score:${active.playerId}:${boardId}${variant ? `:${variant}` : ""}`;
        const previous = readNumber(resolved.local, storageKey);
        const hasPrevious = resolved.local.getItem(storageKey) !== null;
        const best = BOARD_ORDER[boardId] === "asc";
        const whole = Math.round(value);
        const next = best && hasPrevious ? Math.min(previous, whole) : whole;
        const posted = !hasPrevious || next !== previous;
        writeNumber(resolved.local, storageKey, next);
        if (posted) resolved.local.setItem(`${storageKey}:meta`, stable2(metaObj));
        return { accepted: true, posted, value: next, order: best ? "asc" : "desc" };
      },
      getSession() {
        return mockSessionInfo();
      },
      async refreshSession() {
        return mockSessionInfo();
      },
      supports: () => false,
      sessionState: () => active ? { status: "live" } : { status: "none" },
      onSessionState: () => () => void 0,
      importStatus: async () => null,
      recordImport: () => Promise.reject(new HubSdkError("unsupported", "This hub does not have import.v1")),
      getInventory: async () => noSessionInventory(),
      equipItem: async (input) => noSessionEquip(input),
      signIn(gameId, opts) {
        const game = canonicalGameId(gameId);
        if (!game) throw new HubSdkError("bad_game", `Unknown game "${gameId}"`);
        goSignIn(game, opts ?? {}, visitEnvOf(env, resolved), resolved.assign);
      },
      async getLeaderboard(boardId, opts) {
        if (!isBoardId(boardId)) throw new HubSdkError("bad_board", `Unknown board "${boardId}"`);
        const variant = opts?.variant ?? "";
        const order = BOARD_ORDER[boardId] === "asc" ? "asc" : "desc";
        if (!active) return { boardId, variant, order, rows: [], me: null };
        if (boardId === "nobu_trial_time" && !isNobuVariant(variant)) throw new HubSdkError("bad_variant", "Unknown level");
        const raw = resolved.local.getItem(`hub:score:${active.playerId}:${boardId}${variant ? `:${variant}` : ""}`);
        if (raw === null) return { boardId, variant, order, rows: [], me: null };
        const row = { userId: active.playerId, name: active.playerId, value: Number(raw), rank: 1 };
        return { boardId, variant, order, rows: [row], me: row };
      },
      async loadSave() {
        return active ? readSave(active) : { ...EMPTY_SAVE };
      },
      async writeSave(data, opts) {
        const text = encodeSave(data);
        if (!active) return { ...EMPTY_SAVE };
        const current = readSave(active);
        const version = current.version ?? "";
        if (typeof opts?.ifVersion === "string" && opts.ifVersion !== version) {
          throw new HubSdkError("save_conflict", "The cloud save changed since it was read", void 0, void 0, void 0, void 0, { ...current, version });
        }
        const stored = { data: JSON.parse(text), updatedAt: bucketNow(), version: `mock-${Number(version.slice(5)) + 1}` };
        resolved.local.setItem(`hub:save:${active.playerId}:${active.game}`, JSON.stringify(stored));
        return stored;
      },
      async feedbackAccess() {
        return active ? { ok: true, username: active.playerId } : { ok: false, reason: "standalone" };
      },
      async submitFeedback(input) {
        if (!active) throw new HubSdkError("standalone", "Feedback needs a hub session");
        if (!input.categories.length && !input.note.trim()) throw new HubSdkError("empty", "Pick an option or write a note");
        const key = `hub:feedback:${active.game}`;
        const list = JSON.parse(resolved.local.getItem(key) ?? "[]");
        const id = `MOCK-${String(list.length + 1).padStart(4, "0")}`;
        list.push({ id, username: active.playerId, ...input, image: input.image ? "(image)" : "" });
        resolved.local.setItem(key, JSON.stringify(list.slice(-50)));
        return { id };
      },
      async earnTickets(amount, reason, key) {
        if (!key) throw new HubSdkError("bad_key", "Idempotency key is required");
        if (!Number.isFinite(amount) || amount <= 0) throw new HubSdkError("bad_amount", "Ticket amount must be positive");
        if (!reason) throw new HubSdkError("bad_reason", "A reason is required");
        if (!active) return { ...NO_SESSION_EARN };
        const session = active;
        const whole = Math.floor(amount);
        if (whole < 1 || whole > 1e6) throw new HubSdkError("bad_amount", "Ticket amount must be a positive whole number");
        if (reason.startsWith("srv_")) throw new HubSdkError("server_reason", "This reason is granted by the server");
        if (session.game === SERVER_ONLY_GAME) throw new HubSdkError("server_reason", "This game's Tickets are granted by its server");
        return withIdem(session.playerId, key, "tickets.earn", stable2({ amount: whole, reason }), () => {
          const rules = MOCK_EARN_RULES[session.game] ?? {};
          const most = Object.prototype.hasOwnProperty.call(rules, reason) ? rules[reason] : void 0;
          if (most === void 0) throw new HubSdkError("unknown_reason", `The hub has no Ticket rule for "${reason}"`);
          if (whole > most) throw new HubSdkError("amount_over_rule", `"${reason}" pays at most ${most} Tickets at once`);
          return { balance: applyCredit(session, whole), capped: false };
        });
      },
      async exchange(tickets, key) {
        if (!key) throw new HubSdkError("bad_key", "Idempotency key is required");
        if (!Number.isFinite(tickets) || tickets <= 0) {
          throw new HubSdkError("bad_amount", "Exchange amount must be positive");
        }
        if (!active) return { verse: 0, ticketsLeft: 0, balance: 0, receiptId: "noop", verseCapLeft: 0 };
        const session = active;
        const requested = Math.floor(tickets);
        return withIdem(session.playerId, key, "tickets.exchange", stable2({ tickets: requested }), () => {
          let verseOut = Math.floor(requested / TICKETS_PER_VERSE);
          if (verseOut <= 0) {
            throw new HubSdkError("below_rate", `Need at least ${TICKETS_PER_VERSE} Tickets to mint 1 Verse`);
          }
          const today = readNumber(resolved.local, verseDayKey(session.game));
          const room = VERSE_DAILY_CAP - today;
          if (room <= 0) throw new HubSdkError("verse_cap", "Daily Verse cap reached for this game");
          verseOut = Math.min(verseOut, room);
          const debit = verseOut * TICKETS_PER_VERSE;
          const balance = readNumber(resolved.local, ticketsKey(session.game));
          if (balance < debit) throw new HubSdkError("insufficient_tickets", "Not enough Tickets");
          const ticketsLeft = balance - debit;
          const verse = readNumber(resolved.local, "hub:verse") + verseOut;
          writeNumber(resolved.local, ticketsKey(session.game), ticketsLeft);
          writeNumber(resolved.local, "hub:verse", verse);
          writeNumber(resolved.local, verseDayKey(session.game), today + verseOut);
          return { verse, ticketsLeft, balance: ticketsLeft, receiptId: crypto.randomUUID(), verseCapLeft: VERSE_DAILY_CAP - (today + verseOut) };
        });
      },
      async spendTickets(shopId, itemId, packs, key) {
        if (!key) throw new HubSdkError("bad_key", "Idempotency key is required");
        if (!shopId || !itemId) throw new HubSdkError("unknown_item", "Unknown item");
        if (!Number.isFinite(packs) || packs <= 0 || Math.floor(packs) !== packs) {
          throw new HubSdkError("bad_amount", "Quantity must be a positive integer");
        }
        const whole = Math.floor(packs);
        if (!active) return { shop_id: shopId, item_id: itemId, packs: whole, units: whole, spent: 0, balance: 0 };
        return refuseShop(active);
      },
      async sellItem(shopId, itemId, packs, key) {
        if (!key) throw new HubSdkError("bad_key", "Idempotency key is required");
        if (!shopId || !itemId) throw new HubSdkError("unknown_item", "Unknown item");
        if (!Number.isFinite(packs) || packs <= 0 || Math.floor(packs) !== packs) {
          throw new HubSdkError("bad_amount", "Quantity must be a positive integer");
        }
        const whole = Math.floor(packs);
        if (!active) return { shop_id: shopId, item_id: itemId, packs: whole, units: whole, credited: 0, balance: 0 };
        return refuseShop(active);
      },
      async getTicketBalance() {
        const serverTime = bucketNow();
        if (!active) return { balance: 0, sessionCapLeft: 0, dailyCapLeft: 0, serverTime };
        const rooms = creditRooms(active);
        return {
          balance: readNumber(resolved.local, ticketsKey(active.game)),
          sessionCapLeft: rooms.sessionRoom,
          dailyCapLeft: rooms.dailyRoom,
          serverTime
        };
      },
      onBeforeExit(callback) {
        beforeExit.add(callback);
        return () => {
          beforeExit.delete(callback);
        };
      },
      exit(_reason) {
        if (!active) return;
        const game = active.game;
        for (const callback of [...beforeExit]) {
          try {
            callback();
          } catch (error) {
            console.warn("hub-sdk: a before-exit callback failed", error);
          }
        }
        resolved.session.removeItem(sessionKey(game));
        active = null;
        resolved.clearBeforeUnload();
        resolved.releasePointer();
        const base = resolved.hubUrl.replace(/\/$/, "");
        resolved.assign(`${base}/#from=${game}`);
      }
    };
  }
  function installHubSdk(sdk = createHubSdk()) {
    if (typeof window !== "undefined") window.hubSdk = sdk;
    return sdk;
  }

  // packages/hub-sdk/src/sessionState.ts
  var SESSION_ENDED_TEXT = Object.freeze({
    saved: "Your hub session has ended. Your progress is saved. Sign in again to keep earning rewards.",
    device: "Your hub session has ended. Your progress is kept on this device until you sign in. Sign in again to keep earning rewards.",
    loaded: "You are signed out of the hub. Sign in to continue with your account's progress. What you do before that stays on this device."
  });

  // packages/hub-sdk/src/realtime/friends.ts
  function missing(what) {
    return new HubSdkError("unsupported", `This hub does not have ${what}`, 404);
  }
  function isMissing(error) {
    const { code, status } = error ?? {};
    return code === "unsupported" && status === 404;
  }
  function asUnsupported(error) {
    if (!(error instanceof HubSdkError)) return error;
    return error.status === 404 || /^RPC function not found/.test(error.message) ? missing("friends and parties") : error;
  }
  function createFriends(rpc) {
    async function call(id, body) {
      try {
        return await rpc(id, body);
      } catch (error) {
        throw asUnsupported(error);
      }
    }
    return {
      async list(state) {
        const answer = await call("friends.list", state === void 0 ? {} : { state });
        return answer.friends ?? [];
      },
      async add(target) {
        return call("friends.add", { ...target });
      },
      async remove(userId) {
        await call("friends.remove", { userId });
      },
      async block(userId) {
        await call("friends.block", { userId });
      },
      async unblock(userId) {
        await call("friends.unblock", { userId });
      }
    };
  }

  // packages/hub-sdk/src/social.ts
  var BEAT_MS = 45e3;
  var ARRIVAL_GIVE_UP_MS = 3e4;
  var ARRIVAL_RETRY_MS = 2e3;
  var ARRIVAL_UNLISTED_MS = 6e3;
  var SEATED = ["version_mismatch", "room_failed", "game_unavailable"];
  var LAST_MATCH_MS = 2e4;
  var JOIN_RETRY_MS = 2e3;
  var JOIN_LIMIT_MS = 6e4;
  var JOIN_AGAIN = ["rt_disconnected", "rt_timeout", "rt_connect_failed", "rt_closed", "timeout", "rate_limited", void 0];
  var REPORT_WAIT_MS = 2e3;
  var PARTY_CHANGED = 1101;
  var PARTY_INVITE = 1102;
  var PARTY_TRAVEL = 1103;
  var FRIENDS_CHANGED = [1104, -1, -2, -3, -9];
  var realTimers = {
    now: () => Date.now(),
    set: (run, ms) => setTimeout(run, ms),
    clear: (timer) => clearTimeout(timer)
  };
  function codeOf(error) {
    const code = error?.code;
    const plain = typeof code === "string" ? code.replace(/^match_rejected:/, "") : "";
    return /^[a-z0-9_]{1,40}$/.test(plain) ? plain : "failed";
  }
  var isOver = (error) => ["session_closed", "unauthorized", "no_session"].includes(codeOf(error));
  function listeners() {
    const all = /* @__PURE__ */ new Set();
    return {
      on(listener) {
        all.add(listener);
        return () => {
          all.delete(listener);
        };
      },
      tell(value) {
        for (const listener of [...all]) {
          try {
            listener(value);
          } catch (error) {
            console.warn("hub-sdk: a social listener failed", error);
          }
        }
      }
    };
  }
  function readInvite(content) {
    const { inviteId, partyId, from, name, size, expiresAt } = content ?? {};
    if (typeof inviteId !== "string" || typeof partyId !== "string" || typeof from !== "string") return null;
    if (typeof size !== "number" || typeof expiresAt !== "number") return null;
    return { inviteId, partyId, from: { userId: from, name: typeof name === "string" ? name : "" }, size, expiresAt };
  }
  var listsParties = /* @__PURE__ */ new WeakMap();
  function createSocial(options) {
    const timers = options.timers ?? realTimers;
    const partyChanged = listeners();
    const invited = listeners();
    const inviteGone = listeners();
    const friendsChanged = listeners();
    const met = /* @__PURE__ */ new Set();
    async function listed(feature) {
      if (!options.supports || met.has(feature)) return true;
      if (!await options.supports(feature)) return met.has(feature);
      met.add(feature);
      return true;
    }
    async function ask(id, body) {
      try {
        return await options.rpc(id, body);
      } catch (error) {
        throw asUnsupported(error);
      }
    }
    async function call(feature, id, body) {
      if (!await listed(feature)) throw missing(feature);
      const answer = await ask(id, body);
      met.add(feature);
      return answer;
    }
    let current = null;
    let asked = 0;
    let taken = 0;
    function take(party, request) {
      if (party && current?.partyId === party.partyId) {
        if (party.rev < current.rev) return;
      } else if (request < taken) {
        if (party || current) void readSoon();
        return;
      }
      taken = Math.max(taken, request);
      if (JSON.stringify(party) === JSON.stringify(current)) return;
      current = party;
      partyChanged.tell(party);
    }
    async function askParty(id, body) {
      const request = ++asked;
      const answer = await call("party.v1", id, body);
      const party = answer.party ?? null;
      take(party, request);
      return { ...answer, party };
    }
    const set = async (body) => {
      await askParty("party.set", body);
    };
    const seen = /* @__PURE__ */ new Set();
    const open = /* @__PURE__ */ new Set();
    function noteInvite(invite, tell) {
      if (seen.has(invite.inviteId)) return;
      seen.add(invite.inviteId);
      open.add(invite.inviteId);
      if (tell) invited.tell(invite);
    }
    function dropInvite(inviteId) {
      if (open.delete(inviteId)) inviteGone.tell(inviteId);
    }
    async function read(tellInvites) {
      const before = [...open];
      const { party, invites = [] } = await askParty("party.get", {});
      for (const id of before) if (!invites.some((invite) => invite.inviteId === id)) dropInvite(id);
      for (const invite of invites) noteInvite(invite, tellInvites);
      return { party, invites };
    }
    let reading = false;
    let readAgain = false;
    async function readSoon() {
      readAgain = true;
      if (reading) return;
      reading = true;
      while (readAgain) {
        readAgain = false;
        await read(true).catch(() => void 0);
      }
      reading = false;
    }
    function hear({ code, content }) {
      if (FRIENDS_CHANGED.includes(code)) friendsChanged.tell();
      else if (code === PARTY_TRAVEL) void readSoon();
      else if (code === PARTY_CHANGED) {
        const { partyId, rev } = content ?? {};
        if (current?.partyId !== partyId || typeof rev !== "number" || rev > current.rev) void readSoon();
      } else if (code === PARTY_INVITE) {
        const invite = readInvite(content);
        if (invite) noteInvite(invite, true);
        else void readSoon();
      }
    }
    let deafen = null;
    function listen() {
      deafen ??= options.realtime?.onNotification(hear) ?? null;
    }
    listen();
    let shard;
    let every = BEAT_MS;
    let requests = null;
    let run = 0;
    let runs = 0;
    let timer = null;
    let nextAt = 0;
    let unlisted = false;
    async function beat() {
      const mine = run;
      const had = met.has("friends.v1");
      if (timer !== null) timers.clear(timer);
      timer = null;
      nextAt = timers.now() + every;
      const request = ++asked;
      try {
        const answer = await call("friends.v1", "social.beat", shard === void 0 ? {} : { shard });
        if (run !== mine) return;
        if (typeof answer.nextMs === "number" && answer.nextMs >= 1e3) every = answer.nextMs;
        take(answer.party ?? null, request);
        if ((answer.invites ?? 0) !== open.size) void readSoon();
        const before = requests ?? 0;
        requests = answer.requests ?? 0;
        if (requests !== before) friendsChanged.tell();
      } catch (error) {
        if (run !== mine) return;
        unlisted = isMissing(error) && !had;
        if (isOver(error) || unlisted) return halt();
      }
      if (run !== mine) return;
      nextAt = timers.now() + every;
      timer = timers.set(() => void beat(), every);
      timer?.unref?.();
    }
    function begin() {
      unlisted = false;
      if (!run && typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
      run = ++runs;
      void beat();
    }
    function onVisible() {
      if (!run || document.visibilityState !== "visible" || timers.now() < nextAt) return;
      run = ++runs;
      void beat();
    }
    function halt() {
      if (!run) return;
      run = 0;
      if (timer !== null) timers.clear(timer);
      timer = null;
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
    }
    const rest = createFriends((id, body) => call("friends.v1", id, body));
    const changing = async (change) => {
      const answer = await change;
      friendsChanged.tell();
      return answer;
    };
    const social = {
      friends: {
        list: (state) => rest.list(state),
        add: (target) => changing(rest.add(target)),
        remove: (userId) => changing(rest.remove(userId)),
        unblock: (userId) => changing(rest.unblock(userId)),
        async block(userId) {
          await changing(rest.block(userId));
          if (current) await readSoon();
        }
      },
      party: {
        get current() {
          return current;
        },
        get: async () => (await read(true)).party,
        invites: async () => (await read(false)).invites,
        async invite(userId) {
          await call("party.v1", "party.invite", { userId });
          if (!current) await readSoon();
        },
        async respond(inviteId, accept) {
          try {
            const { party } = await askParty("party.respond", { inviteId, accept });
            dropInvite(inviteId);
            return party;
          } catch (error) {
            if (codeOf(error) === "invite_invalid") {
              dropInvite(inviteId);
              void readSoon();
            }
            throw error;
          }
        },
        join: async (friendId) => (await askParty("party.join", { friendId })).party,
        async leave() {
          const request = ++asked;
          await call("party.v1", "party.leave", {});
          take(null, request);
        },
        kick: (userId) => set({ kick: userId }),
        lead: (userId) => set({ leader: userId }),
        setOpen: (open2) => set({ open: open2 }),
        travel: async (game, opts) => (await askParty("party.travel", { game, ...opts })).party,
        async cancelTravel() {
          await askParty("party.travel", { cancel: true });
        },
        async stay(travelId) {
          await call("party.v1", "party.stay", { travelId });
          await readSoon();
        }
      },
      prefs: () => call("friends.v1", "social.prefs", {}),
      setPrefs: (patch) => call("friends.v1", "social.prefs", { set: patch }),
      async report(input) {
        await call("friends.v1", "social.report", input);
      },
      async arrival(versions) {
        try {
          const answer = await ask("party.arrival", versions ? { versions } : {});
          met.add("party.v1").add("friends.v1");
          if (unlisted) begin();
          return answer.arrival ?? null;
        } catch (error) {
          if (isMissing(error) || codeOf(error) === "unsupported" && !await listed("party.v1")) return null;
          throw error;
        }
      },
      async arrived(travelId, result) {
        await call("party.v1", "party.arrived", { travelId, ...result });
      },
      start(opts) {
        shard = opts?.shard;
        listen();
        begin();
      },
      stop() {
        halt();
        unlisted = false;
        deafen?.();
        deafen = null;
      },
      onParty: partyChanged.on,
      onInvite: invited.on,
      onInviteGone: inviteGone.on,
      onFriends: (cb) => friendsChanged.on(() => cb())
    };
    listsParties.set(social, () => listed("party.v1"));
    return social;
  }
  function socialFromSdk(sdk, options = {}) {
    if (!sdk.rpc || !sdk.getSession?.()) return null;
    let second = null;
    return createSocial({
      ...options,
      rpc: (id, body) => sdk.rpc(id, body),
      async supports(feature) {
        if (HUB_FEATURES.some((name) => sdk.supports?.(name))) return sdk.supports?.(feature) === true;
        second ??= sdk.rpc("profile.get");
        try {
          await second;
        } catch (error) {
          second = null;
          throw error;
        }
        return sdk.supports?.(feature) === true;
      }
    });
  }
  function within(work, ms, late, timers) {
    return new Promise((done, fail) => {
      const timer = timers.set(() => done(late), Math.max(0, ms));
      const end = () => timers.clear(timer);
      work.then((value) => {
        end();
        done(value);
      }, (error) => {
        end();
        fail(error);
      });
    });
  }
  async function runPartyArrival(social, adapter, timers = realTimers) {
    const giveUpAt = timers.now() + ARRIVAL_GIVE_UP_MS;
    const unlistedUntil = timers.now() + ARRIVAL_UNLISTED_MS;
    const left = () => giveUpAt - timers.now();
    const wait = (ms) => new Promise((done) => void timers.set(done, ms));
    const failed = (code) => ({ result: "failed", code });
    const report = (travelId2, result) => within(social.arrived(travelId2, result).catch(() => void 0), REPORT_WAIT_MS, void 0, timers);
    let travelId = null;
    let seated = false;
    const noTrip = async () => {
      const lists = listsParties.get(social);
      if (seated || !lists) return false;
      return !await within(lists().catch(() => true), 0, true, timers);
    };
    for (; ; ) {
      let again = ARRIVAL_RETRY_MS;
      try {
        const asking = social.arrival(adapter.versions);
        let arrival = "late";
        const soon = unlistedUntil - timers.now();
        if (!seated && soon > 0) {
          arrival = await within(asking, soon, "late", timers);
          if (arrival === "late" && await noTrip()) return { result: "none" };
        }
        if (arrival === "late") arrival = await within(asking, left(), "late", timers);
        if (!arrival) return { result: "none" };
        if (arrival !== "late") {
          if (arrival.state === "solo") return { result: "solo" };
          if (arrival.state === "ended") return failed(arrival.code ?? "room_ended");
          travelId = arrival.travelId;
          if (arrival.state === "ready" && arrival.matchId) {
            const code = await joinRoom(arrival);
            if (code === null) {
              await report(travelId, { ok: true });
              return { result: "joined" };
            }
            if (code !== "match_ended" && code !== "match_not_found") {
              await report(travelId, { ok: false, code });
              return failed(code);
            }
          } else again = arrival.retryMs ?? ARRIVAL_RETRY_MS;
        }
      } catch (error) {
        const { code, retryable: retryable2 } = error ?? {};
        const passes = typeof code !== "string" || code === "room_failed" || code === "unsupported" || retryable2 === true;
        if (SEATED.includes(code)) seated = true;
        if ((!passes || timers.now() + again >= unlistedUntil) && await noTrip()) return { result: "none" };
        if (!passes) return failed(codeOf(error));
      }
      if (left() > 0) await wait(Math.min(again, left()));
      if (left() > 0) continue;
      if (travelId) await report(travelId, { ok: false, code: "room_failed" });
      return failed("room_failed");
    }
    async function joinRoom(arrival) {
      const joiningAt = timers.now();
      let busyAt = null;
      for (; ; ) {
        let code = "timeout";
        let until = 0;
        try {
          const join = async () => {
            await adapter.join(arrival);
            return "joined";
          };
          if (await within(join(), JOIN_LIMIT_MS - (timers.now() - joiningAt), "late", timers) === "joined") return null;
        } catch (error) {
          code = codeOf(error);
          if (code === "already_in_match") until = (busyAt ??= timers.now()) + LAST_MATCH_MS;
          else if (JOIN_AGAIN.includes(error?.code)) until = joiningAt + JOIN_LIMIT_MS;
        }
        const next = timers.now() + JOIN_RETRY_MS;
        if (next > until || next >= joiningAt + JOIN_LIMIT_MS) return code;
        await wait(JOIN_RETRY_MS);
      }
    }
  }

  // packages/hub-sdk/src/realtime/protocol.ts
  var utf8Encoder = new TextEncoder();
  var utf8Decoder = new TextDecoder();
  function utf8Encode(text) {
    return utf8Encoder.encode(text);
  }
  function utf8Decode(bytes) {
    return utf8Decoder.decode(bytes);
  }
  function bytesToBase64(bytes) {
    let binary = "";
    const chunk = 32768;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }
  function base64ToBytes(text) {
    const binary = atob(text);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  }
  function encodePayload(data) {
    if (data === void 0) return new Uint8Array(0);
    if (data instanceof Uint8Array) return data;
    if (typeof data === "string") return utf8Encode(data);
    return utf8Encode(JSON.stringify(data));
  }
  function presenceFromWire(p) {
    return { userId: p?.user_id ?? "", sessionId: p?.session_id ?? "", username: p?.username ?? "" };
  }
  function presenceToWire(p) {
    return { user_id: p.userId, session_id: p.sessionId, username: p.username };
  }
  function matchmakerUserFromWire(u) {
    return {
      presence: presenceFromWire(u?.presence),
      stringProperties: { ...u?.string_properties ?? {} },
      numericProperties: { ...u?.numeric_properties ?? {} }
    };
  }
  function labelFromWire(label) {
    if (label === null || label === void 0) return null;
    if (typeof label === "string") return label;
    return typeof label.value === "string" ? label.value : null;
  }
  function opCodeFromWire(op) {
    const n = typeof op === "number" ? op : Number(op ?? 0);
    return Number.isFinite(n) ? n : 0;
  }
  function timeFromWire(value) {
    if (typeof value === "number") return value;
    if (!value) return 0;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
  }
  function channelJoinBody(target, persistence, hidden2) {
    if ("room" in target) return { target: target.room, type: 1, persistence, hidden: hidden2 };
    if ("direct" in target) return { target: target.direct, type: 2, persistence, hidden: hidden2 };
    return { target: target.group, type: 3, persistence, hidden: hidden2 };
  }
  function chatContentFromWire(raw) {
    if (!raw) return { text: "" };
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const obj = parsed;
        return { ...obj, text: typeof obj.text === "string" ? obj.text : "" };
      }
      return { text: typeof parsed === "string" ? parsed : String(parsed) };
    } catch {
      return { text: raw };
    }
  }
  function chatMessageFromWire(m) {
    return {
      channelId: m.channel_id ?? "",
      messageId: m.message_id ?? "",
      senderId: m.sender_id ?? "",
      username: m.username ?? "",
      content: chatContentFromWire(m.content),
      createdAt: timeFromWire(m.create_time),
      persistent: m.persistent === true
    };
  }
  function errorCodeFromMessage(message, fallback) {
    if (!message) return fallback;
    const stripped = message.replace(/^\s*(?:Error:\s*)?/, "");
    const match = /^[a-z0-9_:.-]+/.exec(stripped);
    return match ? match[0] : fallback;
  }
  var RT_ERROR = {
    RUNTIME_EXCEPTION: 0,
    UNRECOGNIZED_PAYLOAD: 1,
    MISSING_PAYLOAD: 2,
    BAD_INPUT: 3,
    MATCH_NOT_FOUND: 4,
    MATCH_JOIN_REJECTED: 5,
    RUNTIME_FUNCTION_NOT_FOUND: 6,
    RUNTIME_FUNCTION_EXCEPTION: 7
  };
  function errorFromEnvelope(error, kind = "other") {
    const message = error.message ?? "";
    if (error.code === RT_ERROR.MATCH_NOT_FOUND) return new HubSdkError("match_not_found", message || "Match not found");
    if (error.code === RT_ERROR.MATCH_JOIN_REJECTED || kind === "match_join" && error.code !== RT_ERROR.RUNTIME_EXCEPTION) {
      const reason = errorCodeFromMessage(message, "rejected");
      return new HubSdkError(`match_rejected:${reason}`, message || "Match join rejected");
    }
    return new HubSdkError(errorCodeFromMessage(message, "rt_error"), message || "Realtime error");
  }

  // packages/hub-sdk/src/realtime/client.ts
  var Emitter = class {
    list = /* @__PURE__ */ new Set();
    on(cb) {
      this.list.add(cb);
      return () => {
        this.list.delete(cb);
      };
    }
    get size() {
      return this.list.size;
    }
    emit(...args) {
      for (const cb of [...this.list]) {
        try {
          cb(...args);
        } catch (error) {
          console.error("[hub-sdk realtime] listener failed", error);
        }
      }
    }
    clear() {
      this.list.clear();
    }
  };
  var MATCH_QUEUE_MAX = 256;
  var CONNECTING = 0;
  var OPEN = 1;
  var HEARTBEAT_GRACE_MS = 1e3;
  function samePresence(a, b) {
    return a.userId === b.userId && a.sessionId === b.sessionId;
  }
  function matchData(matchId, opCode, data, sender, reliable) {
    let text = null;
    return {
      matchId,
      opCode,
      data,
      sender,
      reliable,
      text() {
        if (text === null) text = utf8Decode(data);
        return text;
      },
      json() {
        return JSON.parse(this.text());
      }
    };
  }
  function presenceFromToken(token) {
    try {
      const part = token.split(".")[1] ?? "";
      const json = JSON.parse(utf8Decode(base64ToBytes(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="))));
      return { userId: json.uid ?? "", sessionId: "", username: json.usn ?? "" };
    } catch {
      return { userId: "", sessionId: "", username: "" };
    }
  }
  function matchmakerBody(req) {
    const body = {
      query: req.query,
      min_count: req.minCount,
      max_count: req.maxCount,
      string_properties: req.stringProperties ?? {},
      numeric_properties: req.numericProperties ?? {}
    };
    if (req.countMultiple) body.count_multiple = req.countMultiple;
    return body;
  }
  function createRealtime(options) {
    const timers = options.timers ?? { setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis) };
    const requestTimeoutMs = options.requestTimeoutMs ?? 1e4;
    const openTimeoutMs = options.openTimeoutMs ?? 15e3;
    const now = options.now ?? (() => Date.now());
    const reconnectCfg = options.reconnect === false ? null : {
      maxAttempts: options.reconnect?.maxAttempts ?? Infinity,
      baseDelayMs: options.reconnect?.baseDelayMs ?? 500,
      maxDelayMs: options.reconnect?.maxDelayMs ?? 15e3,
      giveUpAfterMs: options.reconnect?.giveUpAfterMs ?? Infinity
    };
    const heartbeatMs = options.heartbeat === false ? 0 : options.heartbeat?.intervalMs ?? 1e4;
    let state = "idle";
    let self = null;
    let socket = null;
    let cid = 0;
    let attempt = 0;
    let wanted = false;
    let reconnectTimer = null;
    let connecting = null;
    let restoring = false;
    let heartbeatTimer = null;
    let heard = false;
    let downSince = 0;
    let generation = 0;
    let abortConnect = null;
    function isCurrent(gen) {
      return gen === generation && wanted;
    }
    function superseded() {
      return new HubSdkError("rt_closed", "Realtime connection was closed");
    }
    const pending = /* @__PURE__ */ new Map();
    const orphans = /* @__PURE__ */ new Map();
    let joinsInFlight = 0;
    async function joinRequest(body, use) {
      joinsInFlight += 1;
      try {
        return use(await request({ match_join: body }, "match_join"));
      } finally {
        joinsInFlight -= 1;
        if (joinsInFlight === 0) orphans.clear();
      }
    }
    function holdOrphan(matchId, env) {
      if (joinsInFlight === 0 || !matchId) return;
      const held = orphans.get(matchId) ?? [];
      if (held.length < 256) held.push(env);
      orphans.set(matchId, held);
    }
    function replayOrphans(matchId) {
      const held = orphans.get(matchId) ?? [];
      orphans.delete(matchId);
      for (const env of held) onEnvelope(env);
    }
    const matches = /* @__PURE__ */ new Map();
    const channels = /* @__PURE__ */ new Map();
    const matchmaker = /* @__PURE__ */ new Map();
    const stateEvents = new Emitter();
    const matchedEvents = new Emitter();
    const notificationEvents = new Emitter();
    const errorEvents = new Emitter();
    function setState(next, info = {}) {
      if (state === next) return;
      state = next;
      const page = globalThis;
      if (next === "reconnecting") page.addEventListener?.("online", onOnline);
      else page.removeEventListener?.("online", onOnline);
      stateEvents.emit(next, { attempt, ...info });
    }
    function httpBase() {
      if (options.serverUrl) return options.serverUrl.replace(/\/$/, "");
      if (typeof location !== "undefined") return location.origin;
      throw new HubSdkError("no_server", "serverUrl is required outside a browser");
    }
    function wsUrl(token) {
      const base = httpBase().replace(/^http/, "ws");
      return `${base}/ws?lang=en&status=${options.appearOnline === true}&token=${encodeURIComponent(token)}`;
    }
    function rawSend(env) {
      if (!socket || socket.readyState !== OPEN) throw new HubSdkError("rt_closed", "Realtime socket is not open");
      socket.send(JSON.stringify(env));
    }
    function request(env, kind = "other") {
      if (!socket || socket.readyState !== OPEN || state !== "open" && !restoring) {
        return Promise.reject(new HubSdkError(state === "reconnecting" ? "rt_disconnected" : "rt_closed", "Realtime socket is not open"));
      }
      cid += 1;
      const id = String(cid);
      return new Promise((resolve, reject) => {
        const timer = timers.setTimeout(() => {
          pending.delete(id);
          reject(new HubSdkError("rt_timeout", "Realtime request timed out"));
        }, requestTimeoutMs);
        pending.set(id, { resolve, reject, timer, kind });
        try {
          rawSend({ cid: id, ...env });
        } catch (error) {
          timers.clearTimeout(timer);
          pending.delete(id);
          reject(error instanceof HubSdkError ? error : new HubSdkError("rt_closed", String(error)));
        }
      });
    }
    function stopHeartbeat() {
      if (heartbeatTimer !== null) timers.clearTimeout(heartbeatTimer);
      heartbeatTimer = null;
    }
    function heartbeat(ws) {
      stopHeartbeat();
      if (!heartbeatMs) return;
      const after = (ms, run) => {
        heartbeatTimer = timers.setTimeout(() => {
          heartbeatTimer = null;
          if (socket === ws) run();
        }, ms);
        heartbeatTimer.unref?.();
      };
      const orElse = (run) => () => heard ? heartbeat(ws) : run();
      heard = false;
      after(heartbeatMs, orElse(() => {
        try {
          rawSend({ cid: "hb", ping: {} });
        } catch {
        }
        after(requestTimeoutMs, orElse(() => {
          after(HEARTBEAT_GRACE_MS, orElse(() => {
            handleClose(ws, 4e3, "heartbeat timeout");
            try {
              ws.close(4e3, "heartbeat timeout");
            } catch {
            }
          }));
        }));
      }));
    }
    function rejectPending(code) {
      for (const [id, p] of pending) {
        timers.clearTimeout(p.timer);
        pending.delete(id);
        p.reject(new HubSdkError(code, "Realtime socket closed"));
      }
    }
    function closeMatch(entry, reason) {
      if (entry.closed) return;
      entry.closed = true;
      matches.delete(entry.matchId);
      entry.close.emit(reason);
      entry.message.clear();
      entry.presence.clear();
      entry.rejoin.clear();
      entry.close.clear();
      entry.queued.length = 0;
    }
    function onEnvelope(env) {
      if (env.cid) {
        const p = pending.get(env.cid);
        if (p) {
          pending.delete(env.cid);
          timers.clearTimeout(p.timer);
          if (env.error) p.reject(errorFromEnvelope(env.error, p.kind));
          else p.resolve(env);
        }
        return;
      }
      if (env.error) {
        errorEvents.emit(errorFromEnvelope(env.error));
        return;
      }
      if (env.match_data) {
        const d = env.match_data;
        const entry = matches.get(d.match_id ?? "");
        const sender = d.presence && d.presence.user_id ? presenceFromWire(d.presence) : null;
        const bytes = d.data ? base64ToBytes(d.data) : new Uint8Array(0);
        if (!entry) {
          holdOrphan(d.match_id, env);
          return;
        }
        const msg = matchData(entry.matchId, opCodeFromWire(d.op_code), bytes, sender, d.reliable !== false);
        if (entry.message.size === 0) {
          if (entry.early.length < 256) entry.early.push(msg);
        } else {
          entry.message.emit(msg);
        }
        return;
      }
      if (env.match_presence_event) {
        const e = env.match_presence_event;
        const entry = matches.get(e.match_id ?? "");
        if (!entry || entry.rejoining) {
          holdOrphan(e.match_id, env);
          return;
        }
        const joins = (e.joins ?? []).map(presenceFromWire).filter((p) => !samePresence(p, entry.self));
        const leavesAll = (e.leaves ?? []).map(presenceFromWire);
        if (leavesAll.some((p) => samePresence(p, entry.self))) {
          closeMatch(entry, "kicked");
          return;
        }
        for (const p of joins) if (!entry.presences.some((q) => samePresence(p, q))) entry.presences.push(p);
        entry.presences = entry.presences.filter((q) => !leavesAll.some((p) => samePresence(p, q)));
        entry.presence.emit({ joins, leaves: leavesAll });
        return;
      }
      if (env.match_ended) {
        const entry = matches.get(env.match_ended.match_id ?? "");
        if (entry) closeMatch(entry, "ended");
        else holdOrphan(env.match_ended.match_id, env);
        return;
      }
      if (env.matchmaker_matched) {
        const m = env.matchmaker_matched;
        let ticket = m.ticket ?? "";
        for (const entry of matchmaker.values()) {
          if (entry.current === ticket) {
            ticket = entry.original;
            matchmaker.delete(entry.original);
            break;
          }
        }
        matchedEvents.emit({
          ticket,
          matchId: m.match_id || null,
          token: m.token || null,
          self: matchmakerUserFromWire(m.self),
          users: (m.users ?? []).map(matchmakerUserFromWire)
        });
        return;
      }
      if (env.channel_message) {
        const msg = chatMessageFromWire(env.channel_message);
        const entry = channels.get(msg.channelId);
        if (entry) entry.message.emit(msg);
        return;
      }
      if (env.channel_presence_event) {
        const e = env.channel_presence_event;
        const entry = channels.get(e.channel_id ?? "");
        if (!entry) return;
        const joins = (e.joins ?? []).map(presenceFromWire);
        const leaves = (e.leaves ?? []).map(presenceFromWire);
        for (const p of joins) if (!entry.presences.some((q) => samePresence(p, q))) entry.presences.push(p);
        entry.presences = entry.presences.filter((q) => !leaves.some((p) => samePresence(p, q)));
        entry.presence.emit({ joins, leaves });
        return;
      }
      if (env.notifications) {
        for (const n of env.notifications.notifications ?? []) {
          let content = n.content;
          try {
            content = n.content ? JSON.parse(n.content) : null;
          } catch {
          }
          notificationEvents.emit({
            id: n.id ?? "",
            subject: n.subject ?? "",
            code: typeof n.code === "number" ? n.code : Number(n.code ?? 0),
            content,
            senderId: n.sender_id ?? "",
            persistent: n.persistent === true,
            createdAt: timeFromWire(n.create_time)
          });
        }
      }
    }
    async function openSocket(gen) {
      if (!openTimeoutMs || !Number.isFinite(openTimeoutMs)) return openSocketNow(gen);
      let timer;
      let expired = false;
      const attemptPromise = openSocketNow(gen, () => expired);
      try {
        await Promise.race([
          attemptPromise,
          new Promise((_, reject) => {
            timer = timers.setTimeout(() => {
              expired = true;
              reject(timeoutError("Realtime connect", openTimeoutMs));
            }, openTimeoutMs);
          })
        ]);
      } catch (error) {
        if (expired) attemptPromise.catch(() => void 0);
        if (expired && isCurrent(gen)) {
          const ws = socket;
          if (ws && ws.readyState !== OPEN) {
            socket = null;
            try {
              ws.close(1e3, "connect timeout");
            } catch {
            }
          }
        }
        throw error;
      } finally {
        if (timer !== void 0) timers.clearTimeout(timer);
      }
    }
    async function openSocketNow(gen, abandoned = () => false) {
      const token = await options.getToken();
      if (!isCurrent(gen) || abandoned()) throw superseded();
      const Impl = options.WebSocketImpl ?? globalThis.WebSocket;
      if (!Impl) throw new HubSdkError("rt_unavailable", "WebSocket is not available");
      const ws = new Impl(wsUrl(token));
      socket = ws;
      await new Promise((resolve, reject) => {
        let opened = false;
        ws.onopen = () => {
          opened = true;
          resolve();
        };
        ws.onerror = () => {
          if (!opened) reject(new HubSdkError("rt_connect_failed", "Realtime socket failed to open"));
        };
        ws.onclose = (event) => {
          if (!opened) {
            reject(new HubSdkError("rt_connect_failed", `Realtime socket closed (${event.code})`));
            return;
          }
          handleClose(ws, event.code, event.reason);
        };
        ws.onmessage = (event) => {
          if (socket !== ws) return;
          heard = true;
          let env;
          try {
            env = JSON.parse(typeof event.data === "string" ? event.data : String(event.data));
          } catch {
            return;
          }
          onEnvelope(env);
        };
      });
      if (!isCurrent(gen) || socket !== ws || abandoned()) {
        if (socket === ws) socket = null;
        try {
          ws.close(1e3, "client disconnect");
        } catch {
        }
        throw superseded();
      }
      self = presenceFromToken(token);
    }
    async function restore(gen) {
      for (const entry of [...matches.values()]) {
        if (entry.closed) continue;
        try {
          entry.rejoining = true;
          await joinRequest({ match_id: entry.matchId, metadata: entry.metadata ?? {} }, (env) => {
            if (!isCurrent(gen)) throw superseded();
            const m = env.match ?? {};
            entry.self = presenceFromWire(m.self);
            if (entry.self.sessionId) self = entry.self;
            entry.label = labelFromWire(m.label);
            entry.presences = (m.presences ?? []).map(presenceFromWire).filter((p) => !samePresence(p, entry.self));
            entry.rejoining = false;
            replayOrphans(entry.matchId);
          }).finally(() => {
            entry.rejoining = false;
          });
          if (entry.closed) continue;
          while (entry.queued.length) {
            rawSend({ match_data_send: entry.queued[0] });
            entry.queued.shift();
          }
          entry.rejoined = true;
          entry.rejoin.emit();
        } catch (error) {
          if (error instanceof HubSdkError && (error.code === "rt_disconnected" || error.code === "rt_closed")) throw error;
          closeMatch(entry, "rejoin_failed");
        }
      }
      for (const entry of [...channels.values()]) {
        try {
          const env = await request({ channel_join: channelJoinBody(entry.target, entry.persistence, entry.hidden) });
          if (!isCurrent(gen)) throw superseded();
          entry.presences = (env.channel?.presences ?? []).map(presenceFromWire);
          if (env.channel?.self?.session_id) self = presenceFromWire(env.channel.self);
        } catch (error) {
          if (error instanceof HubSdkError && (error.code === "rt_disconnected" || error.code === "rt_closed")) throw error;
          errorEvents.emit(error instanceof HubSdkError ? error : new HubSdkError("rt_error", String(error)));
        }
      }
      for (const entry of [...matchmaker.values()]) {
        try {
          const env = await request({ matchmaker_add: matchmakerBody(entry.request) });
          if (!isCurrent(gen)) throw superseded();
          entry.current = env.matchmaker_ticket?.ticket ?? entry.current;
        } catch (error) {
          if (error instanceof HubSdkError && (error.code === "rt_disconnected" || error.code === "rt_closed")) throw error;
          matchmaker.delete(entry.original);
          errorEvents.emit(error instanceof HubSdkError ? error : new HubSdkError("rt_error", String(error)));
        }
      }
    }
    async function establish(isReconnect, gen) {
      if (!isCurrent(gen)) throw superseded();
      await openSocket(gen);
      if (!isCurrent(gen)) throw superseded();
      if (isReconnect) {
        restoring = true;
        try {
          await restore(gen);
        } finally {
          restoring = false;
        }
        if (!isCurrent(gen)) throw superseded();
      }
      attempt = 0;
      downSince = 0;
      if (socket) heartbeat(socket);
      setState("open");
    }
    function reconnect() {
      reconnectTimer = null;
      if (!wanted) return;
      const gen = generation;
      establish(true, gen).catch((error) => {
        if (!isCurrent(gen)) return;
        if (reconnectTimer || socket && socket.readyState === OPEN) return;
        socket = null;
        scheduleReconnect(void 0, error instanceof Error ? error.message : String(error));
      });
    }
    function onOnline() {
      if (socket && socket.readyState !== CONNECTING) return;
      if (reconnectTimer) {
        timers.clearTimeout(reconnectTimer);
      } else {
        generation += 1;
        const ws = socket;
        socket = null;
        ws?.close(1e3, "online again");
      }
      reconnect();
    }
    function scheduleReconnect(code, reason) {
      if (!downSince) downSince = now();
      const left = reconnectCfg ? reconnectCfg.giveUpAfterMs - (now() - downSince) : 0;
      if (!reconnectCfg || !wanted || attempt >= reconnectCfg.maxAttempts || left <= 0) {
        wanted = false;
        downSince = 0;
        restoring = false;
        setState("closed", { code, reason });
        for (const entry of [...matches.values()]) closeMatch(entry, "rejoin_failed");
        return;
      }
      for (const entry of matches.values()) entry.rejoined = false;
      setState("reconnecting", { code, reason });
      const hundredth = reconnectCfg.giveUpAfterMs / 100;
      if (left < hundredth) {
        reconnectTimer = timers.setTimeout(() => {
          reconnectTimer = null;
          if (wanted) scheduleReconnect(code, reason);
        }, left + hundredth);
        return;
      }
      const limit = Math.min(reconnectCfg.maxDelayMs, reconnectCfg.baseDelayMs * 2 ** attempt, left / 2);
      attempt += 1;
      reconnectTimer = timers.setTimeout(reconnect, limit * Math.random());
    }
    function handleClose(ws, code, reason) {
      if (socket !== ws) return;
      socket = null;
      stopHeartbeat();
      rejectPending("rt_disconnected");
      if (!wanted) {
        setState("closed", { code, reason });
        return;
      }
      scheduleReconnect(code, reason);
    }
    function matchHandle(entry) {
      return {
        get matchId() {
          return entry.matchId;
        },
        get label() {
          return entry.label;
        },
        get self() {
          return entry.self;
        },
        get presences() {
          return entry.presences;
        },
        get state() {
          if (entry.closed) return "closed";
          return state === "open" || entry.rejoined ? "open" : "reconnecting";
        },
        send(opCode, data, opts) {
          if (entry.closed) return false;
          const live = !!socket && socket.readyState === OPEN && (state === "open" || entry.rejoined);
          if (!live && !opts?.queue) return false;
          const body = {
            match_id: entry.matchId,
            op_code: String(opCode),
            data: bytesToBase64(encodePayload(data))
          };
          if (opts?.to) body.presences = opts.to.map(presenceToWire);
          if (opts?.reliable === false) body.reliable = false;
          else body.reliable = true;
          if (!live) {
            entry.queued.push(body);
            if (entry.queued.length > MATCH_QUEUE_MAX) entry.queued.shift();
            return true;
          }
          try {
            socket.send(JSON.stringify({ match_data_send: body }));
            return true;
          } catch {
            return false;
          }
        },
        onMessage(cb) {
          const off = entry.message.on(cb);
          if (entry.early.length) {
            const early = entry.early.splice(0);
            for (const msg of early) entry.message.emit(msg);
          }
          return off;
        },
        onPresence: (cb) => entry.presence.on(cb),
        onRejoin: (cb) => entry.rejoin.on(cb),
        onClose: (cb) => entry.close.on(cb),
        async leave() {
          if (entry.closed) return;
          try {
            if (state === "open") await request({ match_leave: { match_id: entry.matchId } });
          } catch {
          } finally {
            closeMatch(entry, "left");
          }
        }
      };
    }
    function channelHandle(entry) {
      return {
        get id() {
          return entry.id;
        },
        get target() {
          return entry.target;
        },
        get presences() {
          return entry.presences;
        },
        async send(content) {
          const body = typeof content === "string" ? { text: content } : content;
          const env = await request({ channel_message_send: { channel_id: entry.id, content: JSON.stringify(body) } });
          return { messageId: env.channel_message_ack?.message_id ?? "" };
        },
        async history(opts) {
          const params = new URLSearchParams({ limit: String(Math.max(1, Math.min(100, opts?.limit ?? 30))), forward: "false" });
          if (opts?.cursor) params.set("cursor", opts.cursor);
          const body = await rest(
            `/v2/channel/${encodeURIComponent(entry.id)}?${params}`
          );
          return {
            messages: (body.messages ?? []).map(chatMessageFromWire),
            cursor: body.next_cursor ? body.next_cursor : null
          };
        },
        onMessage: (cb) => entry.message.on(cb),
        onPresence: (cb) => entry.presence.on(cb),
        async leave() {
          if (entry.closed) return;
          entry.closed = true;
          channels.delete(entry.id);
          try {
            if (state === "open") await request({ channel_leave: { channel_id: entry.id } });
          } catch {
          }
          entry.message.clear();
          entry.presence.clear();
        }
      };
    }
    async function rest(path) {
      const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
      const token = await options.getToken();
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      let timer;
      let response;
      let text;
      try {
        ({ response, text } = await Promise.race([
          (async () => {
            const res = await fetchImpl(`${httpBase()}${path}`, {
              headers: { Authorization: `Bearer ${token}` },
              ...controller ? { signal: controller.signal } : {}
            });
            return { response: res, text: await res.text() };
          })(),
          new Promise((_, reject) => {
            timer = timers.setTimeout(() => {
              controller?.abort();
              reject(timeoutError("Realtime REST request", requestTimeoutMs));
            }, requestTimeoutMs);
          })
        ]));
      } finally {
        if (timer !== void 0) timers.clearTimeout(timer);
      }
      if (!response.ok) throw new HubSdkError("rest_failed", text || `HTTP ${response.status}`, response.status);
      return text ? JSON.parse(text) : {};
    }
    async function ensureOpen() {
      if (state === "open") return;
      if (state === "idle" || state === "closed") await api.connect();
      else if (connecting) await connecting;
      if (state !== "open") throw new HubSdkError("rt_disconnected", "Realtime socket is not open");
    }
    const friends = createFriends((id, body) => api.rpc(id, body));
    const api = {
      get state() {
        return state;
      },
      get self() {
        return self;
      },
      connect() {
        if (state === "open") return Promise.resolve();
        if (connecting) return connecting;
        if (state === "reconnecting") {
          return new Promise((resolve, reject) => {
            const off = stateEvents.on((next) => {
              if (next === "open") {
                off();
                resolve();
              } else if (next === "closed") {
                off();
                reject(new HubSdkError("rt_closed", "Realtime socket closed"));
              }
            });
          });
        }
        wanted = true;
        attempt = 0;
        generation += 1;
        const gen = generation;
        let abort;
        const aborted = new Promise((_, reject) => {
          abort = () => reject(superseded());
        });
        abortConnect = abort;
        const attemptPromise = Promise.race([
          Promise.resolve().then(() => establish(false, gen)),
          aborted
        ]).catch((error) => {
          if (!isCurrent(gen)) throw superseded();
          socket = null;
          wanted = false;
          setState("closed", { reason: error instanceof Error ? error.message : String(error) });
          throw error instanceof HubSdkError ? error : new HubSdkError("rt_connect_failed", String(error));
        }).finally(() => {
          if (connecting === attemptPromise) connecting = null;
          if (abortConnect === abort) abortConnect = null;
        });
        connecting = attemptPromise;
        setState("connecting");
        return attemptPromise;
      },
      disconnect() {
        wanted = false;
        generation += 1;
        connecting = null;
        if (abortConnect) {
          const abort = abortConnect;
          abortConnect = null;
          abort();
        }
        if (reconnectTimer) {
          timers.clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        const ws = socket;
        socket = null;
        stopHeartbeat();
        rejectPending("rt_closed");
        for (const entry of [...matches.values()]) closeMatch(entry, "left");
        for (const entry of [...channels.values()]) {
          entry.closed = true;
          entry.message.clear();
          entry.presence.clear();
        }
        channels.clear();
        matchmaker.clear();
        if (ws) {
          try {
            ws.close(1e3, "client disconnect");
          } catch {
          }
        }
        setState("closed", { code: 1e3, reason: "client disconnect" });
      },
      onState: (cb) => stateEvents.on(cb),
      async joinMatch(target, metadata) {
        await ensureOpen();
        const body = "matchId" in target ? { match_id: target.matchId } : { token: target.token };
        if (metadata) body.metadata = metadata;
        return joinRequest(body, (env) => {
          const m = env.match ?? {};
          const matchId = m.match_id ?? ("matchId" in target ? target.matchId : "");
          const existing = matches.get(matchId);
          if (existing) closeMatch(existing, "left");
          const me = presenceFromWire(m.self);
          if (me.sessionId) self = me;
          const entry = {
            matchId,
            label: labelFromWire(m.label),
            self: me,
            presences: (m.presences ?? []).map(presenceFromWire).filter((p) => !samePresence(p, me)),
            metadata,
            message: new Emitter(),
            early: [],
            presence: new Emitter(),
            rejoin: new Emitter(),
            close: new Emitter(),
            closed: false,
            queued: [],
            rejoined: false,
            rejoining: false
          };
          matches.set(matchId, entry);
          replayOrphans(matchId);
          if (entry.closed) throw new HubSdkError("match_ended", "The match ended before the join was done");
          return matchHandle(entry);
        });
      },
      async listMatches(query) {
        const params = new URLSearchParams({ authoritative: "true", limit: String(query?.limit ?? 100) });
        if (query?.label !== void 0) params.set("label", query.label);
        if (query?.query !== void 0) params.set("query", query.query);
        if (query?.minSize !== void 0) params.set("min_size", String(query.minSize));
        if (query?.maxSize !== void 0) params.set("max_size", String(query.maxSize));
        const body = await rest(
          `/v2/match?${params}`
        );
        return (body.matches ?? []).map((m) => ({
          matchId: m.match_id ?? "",
          size: typeof m.size === "number" ? m.size : Number(m.size ?? 0),
          label: labelFromWire(m.label),
          authoritative: m.authoritative !== false
        }));
      },
      async joinMatchByQuery(query) {
        const list = await api.listMatches(query);
        const max = query.maxSize;
        const open = list.filter((m) => max === void 0 || m.size < max);
        if (!open.length) return null;
        open.sort((a, b) => query.pick === "fullest" ? b.size - a.size : a.size - b.size);
        return api.joinMatch({ matchId: open[0].matchId });
      },
      async joinViaRpc(rpcId, body, metadata) {
        const placed = await api.rpc(rpcId, body ?? {});
        const matchId = placed.matchId ?? placed.match_id;
        if (!matchId) throw new HubSdkError("match_not_found", `${rpcId} returned no matchId`);
        return api.joinMatch({ matchId }, metadata);
      },
      async addMatchmaker(req) {
        await ensureOpen();
        const env = await request({ matchmaker_add: matchmakerBody(req) });
        const ticket = env.matchmaker_ticket?.ticket ?? "";
        matchmaker.set(ticket, { original: ticket, current: ticket, request: { ...req } });
        return { ticket };
      },
      async removeMatchmaker(ticket) {
        const entry = matchmaker.get(ticket);
        matchmaker.delete(ticket);
        if (state !== "open") return;
        await request({ matchmaker_remove: { ticket: entry?.current ?? ticket } });
      },
      onMatchmakerMatched: (cb) => matchedEvents.on(cb),
      async joinChat(target, opts) {
        await ensureOpen();
        const persistence = opts?.persistence ?? true;
        const hidden2 = opts?.hidden ?? false;
        const env = await request({ channel_join: channelJoinBody(target, persistence, hidden2) });
        const c = env.channel ?? {};
        const id = c.id ?? "";
        if (c.self?.session_id) self = presenceFromWire(c.self);
        const existing = channels.get(id);
        if (existing) return channelHandle(existing);
        const entry = {
          id,
          target,
          persistence,
          hidden: hidden2,
          presences: (c.presences ?? []).map(presenceFromWire),
          message: new Emitter(),
          presence: new Emitter(),
          closed: false
        };
        channels.set(id, entry);
        return channelHandle(entry);
      },
      async rpc(id, body) {
        await ensureOpen();
        const env = await request({ rpc: { id, payload: JSON.stringify(body ?? {}) } });
        const raw = env.rpc?.payload ?? "";
        const parsed = raw ? JSON.parse(raw) : {};
        if (parsed && typeof parsed === "object" && typeof parsed.error === "string") {
          throw new HubSdkError(parsed.error, parsed.message || parsed.error, bodyStatus(parsed), void 0, void 0, void 0, errorDetails(parsed));
        }
        return parsed;
      },
      onNotification: (cb) => notificationEvents.on(cb),
      onError: (cb) => errorEvents.on(cb),
      friends: { ...friends, add: async (target) => void await friends.add(target) }
    };
    return api;
  }
  function realtimeFromSdk(sdk, options) {
    if (!sdk.getSession || !sdk.getSession()) return null;
    return createRealtime({
      ...options,
      getToken: async () => {
        const s = sdk.getSession?.();
        if (!s) throw new HubSdkError("no_session", "No hub session");
        if (s.expiresAt && s.expiresAt - Date.now() < 3e5 && sdk.refreshSession) {
          const fresh = await sdk.refreshSession();
          if (!fresh) throw new HubSdkError("no_session", "No hub session");
          return fresh.token;
        }
        return s.token;
      }
    });
  }

  // packages/hub-sdk/src/realtime/chatRules.ts
  var CHAT_TEXT_MAX = 120;
  var CHAT_RAW_MAX_BYTES = 512;
  var CHAT_COLORS = ["yellow", "red", "green", "cyan", "purple", "white", "flash1", "flash2", "flash3", "glow1", "glow2", "glow3"];
  var CHAT_EFFECTS = ["wave", "wave2", "shake", "scroll", "slide"];
  var CHAT_RATE = { burst: 5, refillMs: 1500, guestRefillMs: 3e3, duplicateWindowMs: 3e4 };
  var STRIP = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤⁦-⁯﻿]/g;
  function normalizeChatText(text) {
    let out = text;
    try {
      out = out.normalize("NFC");
    } catch {
    }
    return out.replace(/[\t\n\r\f\v]/g, " ").replace(STRIP, "").replace(/\s+/g, " ").trim();
  }
  function byteLength(text) {
    let n = 0;
    for (let i = 0; i < text.length; i += 1) {
      const c = text.charCodeAt(i);
      if (c < 128) n += 1;
      else if (c < 2048) n += 2;
      else if (c >= 55296 && c <= 56319) {
        n += 4;
        i += 1;
      } else n += 3;
    }
    return n;
  }
  function validateChatContent(raw) {
    if (typeof raw !== "string" || byteLength(raw) > CHAT_RAW_MAX_BYTES) return { ok: false, code: "chat_too_long" };
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, code: "chat_bad_json" };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, code: "chat_bad_json" };
    const body = parsed;
    if (typeof body.text !== "string") return { ok: false, code: "chat_bad_json" };
    const text = normalizeChatText(body.text);
    if (!text) return { ok: false, code: "chat_empty" };
    if (text.length > CHAT_TEXT_MAX) return { ok: false, code: "chat_too_long" };
    const content = { text };
    if (typeof body.color === "string" && CHAT_COLORS.includes(body.color)) content.color = body.color;
    if (typeof body.effect === "string" && CHAT_EFFECTS.includes(body.effect)) content.effect = body.effect;
    return { ok: true, content };
  }
  var CHAT_RULE_FIXTURES = [
    { raw: '{"text":"hello"}', expect: "ok:hello" },
    { raw: '{"text":"  hi   there \\n you "}', expect: "ok:hi there you" },
    { raw: '{"text":"a\\u200bb\\u0007c"}', expect: "ok:abc" },
    { raw: '{"text":"   "}', expect: "chat_empty" },
    { raw: '{"text":""}', expect: "chat_empty" },
    { raw: `{"text":"${"x".repeat(121)}"}`, expect: "chat_too_long" },
    { raw: `{"text":"${"x".repeat(120)}"}`, expect: `ok:${"x".repeat(120)}` },
    { raw: `{"text":"${"x".repeat(600)}"}`, expect: "chat_too_long" },
    { raw: "not json", expect: "chat_bad_json" },
    { raw: '"just a string"', expect: "chat_bad_json" },
    { raw: "[1,2]", expect: "chat_bad_json" },
    { raw: '{"text":5}', expect: "chat_bad_json" },
    { raw: '{"text":"e\\u0301"}', expect: "ok:é" },
    { raw: '{"text":"hey","color":"red","effect":"wave","extra":1}', expect: "ok:hey|red|wave" },
    { raw: '{"text":"hey","color":"blink","effect":"spin"}', expect: "ok:hey" }
  ];
  function chatRuleOutcome(result) {
    if (!result.ok) return result.code;
    const parts = [result.content.text];
    if (result.content.color) parts.push(result.content.color);
    if (result.content.effect) parts.push(result.content.effect);
    return `ok:${parts.join("|")}`;
  }
  function takeChatToken(state, now, refillMs, burst = CHAT_RATE.burst) {
    let tokens = burst;
    let last = now;
    if (state) {
      const [t, l] = state.split(":");
      const pt = Number(t);
      const pl = Number(l);
      if (Number.isFinite(pt) && Number.isFinite(pl)) {
        tokens = Math.min(burst, pt + Math.max(0, now - pl) / refillMs);
        last = now;
      }
    }
    if (tokens < 1) return { allowed: false, state: `${tokens}:${last}` };
    return { allowed: true, state: `${tokens - 1}:${last}` };
  }

  // packages/hub-sdk/src/realtime/mock.ts
  function wire(p) {
    return presenceToWire(p);
  }
  function mockLabelMatches(label, query) {
    if (!query.trim()) return true;
    let parsed = {};
    try {
      parsed = label ? JSON.parse(label) : {};
    } catch {
      return false;
    }
    for (const term of query.trim().split(/\s+/)) {
      const m = /^([+-]?)label\.([A-Za-z0-9_]+):(.*)$/.exec(term);
      if (!m) continue;
      const [, sign, key, rawValue] = m;
      if (sign !== "+" && sign !== "-") continue;
      const actual = parsed[key];
      let ok;
      const value = rawValue;
      if (value.startsWith("<") || value.startsWith(">")) {
        const n = Number(value.slice(value.startsWith("<=") || value.startsWith(">=") ? 2 : 1));
        const a = Number(actual);
        if (value.startsWith("<=")) ok = a <= n;
        else if (value.startsWith(">=")) ok = a >= n;
        else if (value.startsWith("<")) ok = a < n;
        else ok = a > n;
      } else if (value === "T" || value === "F") {
        ok = actual === (value === "T");
      } else {
        ok = String(actual) === value;
      }
      if (sign === "+" && !ok) return false;
      if (sign === "-" && ok) return false;
    }
    return true;
  }
  function createMockRealtimeServer(options) {
    const now = options?.now ?? (() => Date.now());
    let pending = 0;
    let seq = 0;
    const conns = /* @__PURE__ */ new Set();
    const handlers = /* @__PURE__ */ new Map();
    const matches = /* @__PURE__ */ new Map();
    const relayTokens = /* @__PURE__ */ new Map();
    const rpcs = /* @__PURE__ */ new Map();
    const roomPatterns = [];
    const channels = /* @__PURE__ */ new Map();
    const buckets = /* @__PURE__ */ new Map();
    const lastText = /* @__PURE__ */ new Map();
    const tickets = [];
    let matchedFn = null;
    const usernames = /* @__PURE__ */ new Map();
    function schedule(fn) {
      pending += 1;
      queueMicrotask(() => {
        try {
          fn();
        } finally {
          pending -= 1;
        }
      });
    }
    function push(conn, env) {
      const text = JSON.stringify(env);
      pending += 1;
      setTimeout(() => {
        try {
          if (conn.open && conn.ws.readyState === 1) conn.ws.onmessage?.({ data: text });
        } finally {
          pending -= 1;
        }
      }, 0);
    }
    function errorReply(conn, cid, code, message) {
      push(conn, { cid, error: { code, message } });
    }
    function dispatcherFor(match) {
      return {
        broadcast(opCode, data, to, sender) {
          const bytes = encodePayload(data);
          const targets = to ? [...match.members.values()].filter((c) => to.some((p) => p.sessionId === c.presence.sessionId)) : [...match.members.values()];
          const body = { match_id: match.id, op_code: String(opCode), data: bytesToBase64(bytes), reliable: true };
          if (sender) body.presence = wire(sender);
          for (const c of targets) push(c, { match_data: body });
        },
        kick(presences) {
          for (const p of presences) {
            const c = match.members.get(p.sessionId);
            if (!c) continue;
            push(c, { match_presence_event: { match_id: match.id, leaves: [wire(c.presence)] } });
            removeFromMatch(match, c);
          }
        },
        setLabel(label) {
          match.label = label;
        },
        end() {
          if (match.ended) return;
          match.ended = true;
          for (const c of match.members.values()) {
            push(c, { match_ended: { match_id: match.id } });
            c.matches.delete(match.id);
          }
          match.members.clear();
          matches.delete(match.id);
        }
      };
    }
    function removeFromMatch(match, conn) {
      if (!match.members.delete(conn.presence.sessionId)) return;
      conn.matches.delete(match.id);
      for (const other of match.members.values()) {
        push(other, { match_presence_event: { match_id: match.id, leaves: [wire(conn.presence)] } });
      }
      if (match.handler?.leave) match.handler.leave(match.state, [conn.presence], dispatcherFor(match));
    }
    function newMatch(name, params) {
      seq += 1;
      const id = `mock-${seq}.mock`;
      const handler = name ? handlers.get(name) ?? null : null;
      if (name && !handler) throw new HubSdkError("match_not_found", `No mock match handler "${name}"`);
      const init = handler ? handler.init(params) : { state: null, label: void 0 };
      const match = {
        id,
        name,
        handler,
        state: init.state,
        label: init.label ?? null,
        members: /* @__PURE__ */ new Map(),
        queue: [],
        tick: 0,
        ended: false
      };
      matches.set(id, match);
      return match;
    }
    function joinMatch(conn, cid, body) {
      let matchId = typeof body.match_id === "string" ? body.match_id : "";
      if (!matchId && typeof body.token === "string") matchId = relayTokens.get(body.token) ?? "";
      const match = matches.get(matchId);
      if (!match || match.ended) {
        errorReply(conn, cid, 4, "Match not found");
        return;
      }
      const metadata = body.metadata && typeof body.metadata === "object" ? body.metadata : {};
      if (match.handler?.joinAttempt) {
        const verdict = match.handler.joinAttempt(match.state, conn.presence, metadata);
        if (!verdict.accept) {
          errorReply(conn, cid, 5, verdict.reason ?? "rejected");
          return;
        }
      }
      const others = [...match.members.values()].map((c) => wire(c.presence));
      match.members.set(conn.presence.sessionId, conn);
      conn.matches.add(match.id);
      push(conn, {
        cid,
        match: {
          match_id: match.id,
          authoritative: !!match.handler,
          label: match.label ?? void 0,
          size: match.members.size,
          presences: others,
          self: wire(conn.presence)
        }
      });
      for (const other of match.members.values()) {
        if (other === conn) continue;
        push(other, { match_presence_event: { match_id: match.id, joins: [wire(conn.presence)] } });
      }
      if (match.handler?.join) match.handler.join(match.state, [conn.presence], dispatcherFor(match));
    }
    function dataSend(conn, body) {
      const match = matches.get(String(body.match_id ?? ""));
      if (!match || !match.members.has(conn.presence.sessionId)) return;
      const opCode = Number(body.op_code ?? 0);
      const bytes = typeof body.data === "string" ? base64ToBytes(body.data) : new Uint8Array(0);
      if (match.handler) {
        match.queue.push({ sender: conn.presence, opCode, data: bytes });
        return;
      }
      const to = Array.isArray(body.presences) ? body.presences : null;
      for (const other of match.members.values()) {
        if (other === conn) continue;
        if (to && !to.some((p) => p.session_id === other.presence.sessionId)) continue;
        push(other, {
          match_data: { match_id: match.id, presence: wire(conn.presence), op_code: String(opCode), data: body.data ?? "", reliable: body.reliable !== false }
        });
      }
    }
    function tryMatchmake() {
      const groups = /* @__PURE__ */ new Map();
      for (const t of tickets) {
        const game = t.request.stringProperties?.game ?? "";
        const list = groups.get(game) ?? [];
        list.push(t);
        groups.set(game, list);
      }
      for (const list of groups.values()) {
        const need = list[0].request.minCount;
        const picked = [];
        for (const t of list) {
          if (picked.some((p) => p.conn.presence.userId === t.conn.presence.userId)) continue;
          picked.push(t);
          if (picked.length >= need) break;
        }
        if (picked.length < need) continue;
        for (const p of picked) tickets.splice(tickets.indexOf(p), 1);
        const entries = picked.map((p) => ({ ticket: p.ticket, presence: p.conn.presence, request: p.request }));
        const chosen = matchedFn ? matchedFn(entries) : null;
        let matchId = null;
        let token = null;
        if (typeof chosen === "string" && chosen) {
          matchId = chosen;
        } else {
          const relay = newMatch(null, {});
          seq += 1;
          token = `mock-token-${seq}`;
          relayTokens.set(token, relay.id);
        }
        const users = picked.map((p) => ({
          presence: wire(p.conn.presence),
          string_properties: p.request.stringProperties ?? {},
          numeric_properties: p.request.numericProperties ?? {}
        }));
        picked.forEach((p, i) => {
          const body = { ticket: p.ticket, users, self: users[i] };
          if (matchId) body.match_id = matchId;
          if (token) body.token = token;
          push(p.conn, { matchmaker_matched: body });
        });
      }
    }
    function channelIdFor(target, type) {
      return type === 3 ? `3.${target}..` : `2...${target}`;
    }
    function joinChannel(conn, cid, body) {
      const target = String(body.target ?? "");
      const type = Number(body.type ?? 1);
      if (type === 1 && roomPatterns.length && !roomPatterns.some((p) => p.test(target))) {
        errorReply(conn, cid, 0, "Error: room_not_allowed at mockChannelJoin (mock)");
        return;
      }
      if (type === 2) {
        errorReply(conn, cid, 0, "Error: not_allowed at mockChannelJoin (mock)");
        return;
      }
      const id = channelIdFor(target, type);
      const channel = channels.get(id) ?? { id, members: /* @__PURE__ */ new Map(), history: [] };
      channels.set(id, channel);
      const others = [...channel.members.values()].filter((c) => c !== conn).map((c) => wire(c.presence));
      channel.members.set(conn.presence.sessionId, conn);
      conn.channels.add(id);
      push(conn, { cid, channel: { id, presences: others, self: wire(conn.presence) } });
      for (const other of channel.members.values()) {
        if (other !== conn) push(other, { channel_presence_event: { channel_id: id, joins: [wire(conn.presence)] } });
      }
    }
    function leaveChannel(conn, id) {
      const channel = channels.get(id);
      conn.channels.delete(id);
      if (!channel || !channel.members.delete(conn.presence.sessionId)) return;
      for (const other of channel.members.values()) {
        push(other, { channel_presence_event: { channel_id: id, leaves: [wire(conn.presence)] } });
      }
    }
    function sendChat(conn, cid, body) {
      const channel = channels.get(String(body.channel_id ?? ""));
      if (!channel || !channel.members.has(conn.presence.sessionId)) {
        errorReply(conn, cid, 3, "Error: channel_not_joined at mock");
        return;
      }
      const checked = validateChatContent(String(body.content ?? ""));
      if (!checked.ok) {
        errorReply(conn, cid, 0, `Error: ${checked.code} at mockChannelMessageSend (mock)`);
        return;
      }
      const at = now();
      const userId = conn.presence.userId;
      const bucket = takeChatToken(buckets.get(userId) ?? null, at, CHAT_RATE.refillMs);
      if (!bucket.allowed) {
        buckets.set(userId, bucket.state);
        errorReply(conn, cid, 0, "Error: chat_rate_limited at mockChannelMessageSend (mock)");
        return;
      }
      const last = lastText.get(userId);
      if (last && last.text === checked.content.text && at - last.at < CHAT_RATE.duplicateWindowMs) {
        errorReply(conn, cid, 0, "Error: chat_duplicate at mockChannelMessageSend (mock)");
        return;
      }
      buckets.set(userId, bucket.state);
      lastText.set(userId, { text: checked.content.text, at });
      seq += 1;
      const message = {
        channel_id: channel.id,
        message_id: `msg-${seq}`,
        sender_id: userId,
        username: conn.presence.username,
        content: JSON.stringify(checked.content),
        create_time: new Date(at).toISOString(),
        persistent: true
      };
      channel.history.push(message);
      push(conn, { cid, channel_message_ack: { channel_id: channel.id, message_id: message.message_id } });
      for (const member of channel.members.values()) push(member, { channel_message: message });
    }
    function callRpc(conn, cid, body) {
      const id = String(body.id ?? "");
      const fallback = options?.rpc;
      const fn = rpcs.get(id) ?? (fallback && ((ctx, input2) => fallback(ctx, id, input2)));
      if (!fn) {
        errorReply(conn, cid, 6, `RPC function not found: ${id}`);
        return;
      }
      let input = {};
      try {
        input = typeof body.payload === "string" && body.payload ? JSON.parse(body.payload) : {};
      } catch {
        errorReply(conn, cid, 3, "Error: bad_json at mockRpc (mock)");
        return;
      }
      try {
        const result = fn({ userId: conn.presence.userId }, input);
        push(conn, { cid, rpc: { id, payload: typeof result === "string" ? result : JSON.stringify(result ?? {}) } });
      } catch (error) {
        if (error instanceof HubSdkError && error.status === 404) {
          errorReply(conn, cid, 6, `RPC function not found: ${id}`);
          return;
        }
        const message = error instanceof HubSdkError ? error.code : error instanceof Error ? error.message : String(error);
        errorReply(conn, cid, 7, `Error: ${message} at mockRpc (mock)`);
      }
    }
    function onClientMessage(conn, raw) {
      let env;
      try {
        env = JSON.parse(raw);
      } catch {
        return;
      }
      const cid = env.cid;
      const get = (key) => env[key] && typeof env[key] === "object" ? env[key] : null;
      let body;
      if (body = get("match_join")) return joinMatch(conn, cid, body);
      if (body = get("match_leave")) {
        const match = matches.get(String(body.match_id ?? ""));
        if (match) removeFromMatch(match, conn);
        push(conn, { cid });
        return;
      }
      if (body = get("match_data_send")) return dataSend(conn, body);
      if (body = get("matchmaker_add")) {
        seq += 1;
        const ticket = `mock-ticket-${seq}`;
        const request = {
          query: String(body.query ?? ""),
          minCount: Number(body.min_count ?? 2),
          maxCount: Number(body.max_count ?? 2),
          stringProperties: body.string_properties ?? {},
          numericProperties: body.numeric_properties ?? {}
        };
        if (body.count_multiple) request.countMultiple = Number(body.count_multiple);
        tickets.push({ ticket, conn, request });
        push(conn, { cid, matchmaker_ticket: { ticket } });
        tryMatchmake();
        return;
      }
      if (body = get("matchmaker_remove")) {
        const i = tickets.findIndex((t) => t.ticket === body.ticket && t.conn === conn);
        if (i >= 0) tickets.splice(i, 1);
        push(conn, { cid });
        return;
      }
      if (body = get("channel_join")) return joinChannel(conn, cid, body);
      if (body = get("channel_leave")) {
        leaveChannel(conn, String(body.channel_id ?? ""));
        push(conn, { cid });
        return;
      }
      if (body = get("channel_message_send")) return sendChat(conn, cid, body);
      if (get("channel_message_update") || get("channel_message_remove")) {
        errorReply(conn, cid, 0, "Error: chat_readonly at mock");
        return;
      }
      if (body = get("rpc")) return callRpc(conn, cid, body);
      if (get("ping")) {
        push(conn, { cid, pong: {} });
        return;
      }
      if (cid) errorReply(conn, cid, 1, "Unrecognized payload");
    }
    function cleanup(conn) {
      conn.open = false;
      conns.delete(conn);
      for (const id of [...conn.matches]) {
        const match = matches.get(id);
        if (match) removeFromMatch(match, conn);
      }
      for (const id of [...conn.channels]) leaveChannel(conn, id);
      for (let i = tickets.length - 1; i >= 0; i -= 1) if (tickets[i].conn === conn) tickets.splice(i, 1);
    }
    class FakeSocket {
      readyState = 0;
      onopen = null;
      onclose = null;
      onmessage = null;
      onerror = null;
      conn = null;
      constructor(url) {
        const token = new URL(url).searchParams.get("token") ?? "";
        const userId = token.startsWith("mock:") ? token.slice(5) : "";
        schedule(() => {
          if (!userId || this.readyState !== 0) {
            this.readyState = 3;
            this.onerror?.({});
            this.onclose?.({ code: 4001, reason: "unauthorized" });
            return;
          }
          seq += 1;
          this.conn = {
            ws: this,
            presence: { userId, sessionId: `sess-${seq}`, username: usernames.get(userId) ?? userId },
            matches: /* @__PURE__ */ new Set(),
            channels: /* @__PURE__ */ new Set(),
            open: true
          };
          conns.add(this.conn);
          this.readyState = 1;
          this.onopen?.({});
        });
      }
      send(data) {
        if (this.readyState !== 1 || !this.conn) throw new Error("InvalidStateError");
        const conn = this.conn;
        schedule(() => {
          if (conn.open) onClientMessage(conn, data);
        });
      }
      close(code = 1e3, reason = "") {
        if (this.readyState === 3) return;
        this.readyState = 3;
        if (this.conn) cleanup(this.conn);
        schedule(() => this.onclose?.({ code, reason }));
      }
      /** Server-side drop. */
      drop() {
        if (this.readyState === 3) return;
        this.readyState = 3;
        if (this.conn) cleanup(this.conn);
        schedule(() => this.onclose?.({ code: 1006, reason: "mock drop" }));
      }
    }
    async function mockFetch(input) {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (url.pathname === "/v2/match") {
        const min = url.searchParams.get("min_size");
        const max = url.searchParams.get("max_size");
        const query = url.searchParams.get("query") ?? "";
        const label = url.searchParams.get("label");
        const limit = Number(url.searchParams.get("limit") ?? 100);
        const list = [...matches.values()].filter((m) => m.handler && !m.ended).filter((m) => (min === null || m.members.size >= Number(min)) && (max === null || m.members.size <= Number(max))).filter((m) => (label === null || m.label === label) && mockLabelMatches(m.label, query)).slice(0, limit).map((m) => ({ match_id: m.id, authoritative: true, label: m.label ?? void 0, size: m.members.size }));
        return new Response(JSON.stringify({ matches: list }), { status: 200 });
      }
      if (url.pathname.startsWith("/v2/channel/")) {
        const id = decodeURIComponent(url.pathname.slice("/v2/channel/".length));
        const channel = channels.get(id);
        const limit = Number(url.searchParams.get("limit") ?? 30);
        const offset = Number(url.searchParams.get("cursor") ?? 0) || 0;
        const newestFirst = [...channel?.history ?? []].reverse();
        const page = newestFirst.slice(offset, offset + limit);
        const next = offset + limit < newestFirst.length ? String(offset + limit) : "";
        return new Response(JSON.stringify({ messages: page, next_cursor: next }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    }
    return {
      connect(user) {
        usernames.set(user.userId, user.username ?? user.userId);
        const client = createRealtime({
          serverUrl: "http://mock.realtime",
          getToken: () => `mock:${user.userId}`,
          WebSocketImpl: FakeSocket,
          fetchImpl: mockFetch,
          reconnect: { baseDelayMs: 0, maxDelayMs: 0 },
          requestTimeoutMs: 5e3
        });
        return client;
      },
      registerMatch(name, handler) {
        handlers.set(name, handler);
      },
      createMatch(name, params) {
        return newMatch(name ?? null, params ?? {}).id;
      },
      onMatchmakerMatched(fn) {
        matchedFn = fn;
      },
      registerRpc(id, fn) {
        rpcs.set(id, fn);
      },
      notify(userId, { code, subject, content }) {
        seq += 1;
        const notification = { id: `note-${seq}`, code, subject, content: JSON.stringify(content ?? {}), create_time: new Date(now()).toISOString(), persistent: false };
        for (const conn of conns) if (conn.presence.userId === userId) push(conn, { notifications: { notifications: [notification] } });
      },
      allowRooms(pattern) {
        roomPatterns.push(pattern);
      },
      tick(count = 1) {
        for (let i = 0; i < count; i += 1) {
          for (const match of [...matches.values()]) {
            if (!match.handler || match.ended) continue;
            match.tick += 1;
            const batch = match.queue.splice(0);
            match.handler.loop?.(match.state, batch, dispatcherFor(match), match.tick);
          }
        }
      },
      async flush() {
        let idle = 0;
        for (let i = 0; i < 200 && idle < 3; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          idle = pending === 0 ? idle + 1 : 0;
        }
      },
      drop(userId) {
        for (const conn of [...conns]) {
          if (conn.presence.userId === userId) conn.ws.drop();
        }
      },
      matchesByLabel(query) {
        return [...matches.values()].filter((m) => !m.ended && (!query || query(m.label))).map((m) => ({ matchId: m.id, size: m.members.size, label: m.label, authoritative: !!m.handler }));
      }
    };
  }

  // packages/hub-sdk/src/pageShot.ts
  var MEDIA_WAIT_MS = 1e3;
  var UNDER = "data-hub-feedback-under";
  var CHOSEN = "data-hub-feedback-chosen";
  var AUTO = "data-hub-feedback-auto";
  var SIDES = ["top", "right", "bottom", "left"];
  var library = null;
  function loadPageShot() {
    library ??= Promise.resolve().then(() => (init_modern_screenshot(), modern_screenshot_exports)).catch((error) => {
      library = null;
      throw error;
    });
    return library;
  }
  function holdFrames() {
    const w = window;
    const request = w.requestAnimationFrame;
    const cancel = w.cancelAnimationFrame;
    const queued = /* @__PURE__ */ new Map();
    let next = 0;
    w.requestAnimationFrame = (callback) => {
      next -= 1;
      queued.set(next, callback);
      return next;
    };
    w.cancelAnimationFrame = (handle) => {
      if (!queued.delete(handle)) cancel.call(w, handle);
    };
    let released = false;
    return () => {
      if (released) return;
      released = true;
      w.requestAnimationFrame = request;
      w.cancelAnimationFrame = cancel;
      for (const callback of queued.values()) request.call(w, callback);
    };
  }
  function capturePage(root, skip, maxWidth, holdMs) {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const frozen = [];
    for (const canvas of Array.from(root.querySelectorAll("canvas"))) {
      if (skip.includes(canvas) || !canvas.width || !canvas.height || offscreen(canvas, width, height)) continue;
      try {
        const copy = document.createElement("canvas");
        copy.width = canvas.width;
        copy.height = canvas.height;
        const g = copy.getContext("2d");
        if (!g) continue;
        g.drawImage(canvas, 0, 0);
        canvas.toDataURL = (...args) => copy.toDataURL(...args);
        frozen.push(canvas);
      } catch {
      }
    }
    const under = [];
    for (const node of skip) {
      if (!(node instanceof HTMLCanvasElement)) continue;
      for (let parent = node.parentElement; parent && root.contains(parent); parent = parent.parentElement) {
        if (!parent.hasAttribute(UNDER)) {
          parent.setAttribute(UNDER, "");
          under.push(parent);
        }
      }
    }
    const chosen = [];
    for (const node of Array.from(root.querySelectorAll("option, input"))) {
      const on = node instanceof HTMLOptionElement ? node.selected : node instanceof HTMLInputElement && (node.type === "checkbox" || node.type === "radio") && node.checked;
      if (on) {
        node.setAttribute(CHOSEN, "");
        chosen.push(node);
      }
    }
    const autos = [];
    for (const node of Array.from(root.querySelectorAll("*"))) {
      if (typeof node.computedStyleMap !== "function") break;
      let sides = "";
      try {
        const map = node.computedStyleMap();
        for (const side of SIDES) if (String(map.get(`margin-${side}`)) === "auto") sides += side[0];
      } catch {
        break;
      }
      if (sides) {
        node.setAttribute(AUTO, sides);
        autos.push(node);
      }
    }
    const rootStyle = getComputedStyle(root);
    const margin = `${parseFloat(rootStyle.marginTop) - window.scrollY}px ${rootStyle.marginRight} ${rootStyle.marginBottom} ${parseFloat(rootStyle.marginLeft) - window.scrollX}px`;
    const release = holdFrames();
    const deadline = window.setTimeout(release, holdMs);
    const done = () => {
      window.clearTimeout(deadline);
      release();
      for (const parent of under) parent.removeAttribute(UNDER);
      for (const node of chosen) node.removeAttribute(CHOSEN);
      for (const node of autos) node.removeAttribute(AUTO);
      for (const canvas of frozen) delete canvas.toDataURL;
    };
    return loadPageShot().then(
      ({ domToCanvas: domToCanvas2 }) => domToCanvas2(root, {
        width,
        height,
        scale: Math.min(1, maxWidth / width),
        backgroundColor: null,
        style: { background: "transparent", margin },
        timeout: Math.min(MEDIA_WAIT_MS, holdMs),
        onCloneEachNode: (cloned) => {
          if (!(cloned instanceof HTMLElement)) return;
          if (cloned.hasAttribute(UNDER)) cloned.style.setProperty("background", "none", "important");
          const sides = cloned.getAttribute(AUTO);
          if (sides !== null) {
            for (const side of SIDES) if (sides.includes(side[0])) cloned.style.setProperty(`margin-${side}`, "auto");
            cloned.removeAttribute(AUTO);
          }
          if (cloned instanceof HTMLOptionElement || cloned instanceof HTMLInputElement) {
            const attribute = cloned instanceof HTMLOptionElement ? "selected" : "checked";
            if (cloned.hasAttribute(CHOSEN)) cloned.setAttribute(attribute, "");
            else cloned.removeAttribute(attribute);
            cloned.removeAttribute(CHOSEN);
          }
        },
        filter: (node) => !(node instanceof Element) || !skip.includes(node) && visible(node) && !hidden(node, width, height)
      })
    ).catch(() => null).finally(done);
  }
  function captureBackdrop(root, maxWidth, timeoutMs) {
    if (getComputedStyle(root).backgroundImage === "none") return Promise.resolve(null);
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    return loadPageShot().then(
      ({ domToCanvas: domToCanvas2 }) => domToCanvas2(root, {
        width,
        height,
        scale: Math.min(1, maxWidth / width),
        backgroundColor: null,
        style: { margin: "0" },
        timeout: Math.min(MEDIA_WAIT_MS, timeoutMs),
        filter: () => false
      })
    ).catch(() => null);
  }
  function offscreen(node, width, height) {
    const r = node.getBoundingClientRect();
    return r.right <= 0 || r.bottom <= 0 || r.left >= width || r.top >= height;
  }
  function hidden(node, width, height) {
    if (node instanceof HTMLImageElement) return !node.complete || node.naturalWidth === 0 || offscreen(node, width, height);
    if (node instanceof HTMLCanvasElement || node instanceof HTMLVideoElement || node instanceof SVGSVGElement) return offscreen(node, width, height);
    if (!(node instanceof HTMLElement) || node.tagName === "BODY" || node.tagName === "HTML") return false;
    if (!offscreen(node, width, height)) return false;
    const style = getComputedStyle(node);
    return style.overflowX !== "visible" && style.overflowY !== "visible";
  }
  function visible(node) {
    if (node instanceof HTMLOptionElement || node instanceof HTMLOptGroupElement) return true;
    if (typeof node.checkVisibility === "function") return node.checkVisibility();
    return getComputedStyle(node).display !== "none";
  }
  function pageBackground() {
    for (const node of [document.body, document.documentElement]) {
      if (!node) continue;
      const color = getComputedStyle(node).backgroundColor;
      if (color && color !== "transparent" && !/rgba\(.*,\s*0\)$/.test(color)) return color;
    }
    return "#000";
  }

  // packages/hub-sdk/src/feedback.ts
  var FEEDBACK_CATEGORIES = [
    { id: "broke", label: "Something broke" },
    { id: "unclear", label: "Unclear what to do" },
    { id: "too_hard", label: "Too hard" },
    { id: "too_easy", label: "Too easy" },
    { id: "controls", label: "Controls feel off" },
    { id: "performance", label: "Performance issue" },
    { id: "other", label: "Other" }
  ];
  var FEEDBACK_NOTE_MAX = 2e3;
  var FEEDBACK_IMAGE_MAX = 19e4;
  var FEEDBACK_META_MAX = 15e3;
  var QUEUE_KEY = "hub:feedback:notes";
  var QUEUE_MAX = 4;
  var BREADCRUMB_MAX = 24;
  var ERROR_MAX = 10;
  var DEFAULT_THEME = {
    font: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    titleFont: "inherit",
    background: "rgba(5, 8, 16, 0.62)",
    panel: "#141a26",
    text: "#eef2f8",
    muted: "#9aa6b8",
    accent: "#4fd1e8",
    accentText: "#06131a",
    border: "rgba(255, 255, 255, 0.16)",
    radius: "10px",
    css: ""
  };
  function feedbackTransportFromSdk(sdk) {
    return {
      async access() {
        if (!sdk.feedbackAccess) return { ok: false, reason: "standalone" };
        return sdk.feedbackAccess();
      },
      async submit(input) {
        if (!sdk.submitFeedback) throw new HubSdkError("standalone", "Feedback needs a hub session");
        return sdk.submitFeedback(input);
      },
      author: () => sdk.getSession?.()?.playerId ?? null
    };
  }
  function clip(value, max) {
    const text = typeof value === "string" ? value : value instanceof Error ? `${value.name}: ${value.message}` : String(value);
    return text.length > max ? `${text.slice(0, max)}…` : text;
  }
  function describeError(value) {
    if (value && typeof value === "object") {
      const e = value;
      const out = { message: clip(e.message ?? value, 300) };
      if (typeof e.stack === "string") out.stack = clip(e.stack, 600);
      if (typeof e.at === "number") out.at = e.at;
      else if (typeof e.time === "number") out.at = e.time;
      return out;
    }
    return { message: clip(value, 300) };
  }
  function fitFeedbackMeta(meta, max = FEEDBACK_META_MAX) {
    const out = { ...meta };
    const size = () => JSON.stringify(out).length;
    const trimList = (key, keep) => {
      const list = out[key];
      if (Array.isArray(list) && list.length > keep) out[key] = list.slice(list.length - keep);
    };
    if (size() > max) trimList("breadcrumbs", 8);
    if (size() > max) trimList("errors", 3);
    if (size() > max) {
      const errors = out.errors;
      if (Array.isArray(errors)) out.errors = errors.map((e) => ({ message: clip(e.message ?? "", 160) }));
    }
    if (size() > max) delete out.extra;
    if (size() > max) delete out.breadcrumbs;
    if (size() > max) delete out.player;
    if (size() > max) delete out.errors;
    return out;
  }
  function retryable(error) {
    if (error instanceof HubSdkError) return error.code === "rpc_failed" && (error.status === void 0 || error.status >= 500);
    return error instanceof TypeError;
  }
  function createFeedbackQueue(storage, transport) {
    function read() {
      if (!storage) return [];
      try {
        const raw = storage.getItem(QUEUE_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list.filter((item) => item && typeof item.author === "string" && item.author && item.note) : [];
      } catch {
        return [];
      }
    }
    function write(list) {
      if (!storage) return false;
      const kept = list.slice(-QUEUE_MAX);
      try {
        if (kept.length) storage.setItem(QUEUE_KEY, JSON.stringify(kept));
        else storage.removeItem(QUEUE_KEY);
        return true;
      } catch {
        try {
          storage.setItem(QUEUE_KEY, JSON.stringify(kept.map((item) => ({ ...item, note: { ...item.note, image: "" } }))));
          return true;
        } catch {
          return false;
        }
      }
    }
    function author(access) {
      return (transport.author ? transport.author() : access?.ok ? access.username : null) || null;
    }
    let flushing = false;
    return {
      author,
      add(note, by) {
        if (!by) return false;
        return write([...read(), { id: `${Date.now()}-${Math.random()}`, author: by, note }]);
      },
      async flush(access) {
        if (flushing) return;
        flushing = true;
        try {
          let known2 = access;
          while (read().length) {
            const current = known2 ?? await transport.access().catch(() => null);
            known2 = void 0;
            const me = current?.ok ? author(current) : null;
            const next = me ? read().find((item) => item.author === me) : void 0;
            if (!next) return;
            try {
              await transport.submit(next.note);
            } catch (error) {
              if (retryable(error)) return;
            }
            if (!write(read().filter((item) => item.id !== next.id))) return;
          }
        } finally {
          flushing = false;
        }
      }
    };
  }
  function css(theme) {
    return `
:host { all: initial; }
.root { position: fixed; inset: 0; z-index: 2147483000; font: 14px/1.4 ${theme.font}; color: ${theme.text}; pointer-events: none; }
.root * { box-sizing: border-box; }
.backdrop { position: absolute; inset: 0; background: ${theme.background}; display: flex; align-items: center; justify-content: center; padding: 12px; pointer-events: auto; }
.panel { width: min(460px, 100%); max-height: 100%; overflow: auto; background: ${theme.panel}; border: 1px solid ${theme.border}; border-radius: ${theme.radius}; padding: 14px 16px 12px; box-shadow: 0 18px 60px rgba(0, 0, 0, 0.55); outline: none; }
.head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.title { font-family: ${theme.titleFont}; font-size: 16px; font-weight: 700; letter-spacing: 0.02em; }
.sub { color: ${theme.muted}; font-size: 11px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
button { font: inherit; color: inherit; cursor: pointer; }
.chip { background: transparent; border: 1px solid ${theme.border}; border-radius: ${theme.radius}; padding: 6px 9px; display: inline-flex; gap: 6px; align-items: center; }
.chip kbd { font: inherit; font-size: 10px; color: ${theme.muted}; }
.chip[aria-pressed="true"] { background: ${theme.accent}; border-color: ${theme.accent}; color: ${theme.accentText}; }
.chip[aria-pressed="true"] kbd { color: ${theme.accentText}; }
.chip:focus-visible, .btn:focus-visible, textarea:focus-visible { outline: 2px solid ${theme.accent}; outline-offset: 1px; }
textarea { width: 100%; min-height: 58px; resize: vertical; font: inherit; color: ${theme.text}; background: rgba(0, 0, 0, 0.28); border: 1px solid ${theme.border}; border-radius: ${theme.radius}; padding: 7px 9px; }
textarea::placeholder { color: ${theme.muted}; }
.shot { margin-top: 10px; position: relative; border: 1px solid ${theme.border}; border-radius: ${theme.radius}; overflow: hidden; background: #000; }
.shot canvas { display: block; max-width: 100%; max-height: 32vh; width: auto; height: auto; margin: 0 auto; touch-action: none; }
.shot.draw canvas { cursor: crosshair; }
.shotbar { display: flex; gap: 6px; align-items: center; justify-content: space-between; margin-top: 6px; color: ${theme.muted}; font-size: 11px; }
.shotbar .tools { display: flex; gap: 6px; }
.mini { background: transparent; border: 1px solid ${theme.border}; border-radius: ${theme.radius}; padding: 3px 8px; font-size: 11px; }
.mini[aria-pressed="true"] { border-color: ${theme.accent}; color: ${theme.accent}; }
.foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; }
.hint { color: ${theme.muted}; font-size: 11px; }
.actions { display: flex; gap: 8px; }
.btn { border: 1px solid ${theme.border}; background: transparent; border-radius: ${theme.radius}; padding: 7px 14px; }
.btn.primary { background: ${theme.accent}; border-color: ${theme.accent}; color: ${theme.accentText}; font-weight: 700; }
.btn[disabled] { opacity: 0.5; cursor: default; }
.msg { color: ${theme.muted}; margin: 4px 0 2px; min-height: 18px; font-size: 12px; }
.msg.bad { color: #ff9a8a; }
.toast { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); background: ${theme.panel}; border: 1px solid ${theme.border}; border-radius: ${theme.radius}; padding: 8px 12px; display: flex; gap: 10px; align-items: center; font-size: 12px; pointer-events: auto; box-shadow: 0 8px 30px rgba(0, 0, 0, 0.5); max-width: calc(100% - 24px); }
.toast button { border: 1px solid ${theme.accent}; color: ${theme.accent}; background: transparent; border-radius: ${theme.radius}; padding: 3px 9px; font-size: 12px; }
@media (prefers-reduced-motion: no-preference) { .panel { animation: fb-in 90ms ease-out; } @keyframes fb-in { from { opacity: 0; transform: translateY(6px); } } }
${theme.css}`;
  }
  var HINT_KEYS = "1–7 pick · Enter send · Esc close";
  function captureCanvases(list, maxWidth, page = false) {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const visible2 = list.map((canvas) => ({ canvas, rect: canvas.getBoundingClientRect() })).filter(({ canvas, rect }) => canvas.width > 0 && canvas.height > 0 && rect.width > 1 && rect.height > 1 && rect.right > 0 && rect.bottom > 0 && rect.left < vw && rect.top < vh);
    if (!visible2.length && !page) return null;
    let left = 0;
    let top = 0;
    let width = vw;
    let height = vh;
    if (visible2.length === 1 && !page) {
      const r = visible2[0].rect;
      left = r.left;
      top = r.top;
      width = r.width;
      height = r.height;
    }
    const scale = Math.min(1, maxWidth / width);
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(width * scale));
    out.height = Math.max(1, Math.round(height * scale));
    const g = out.getContext("2d");
    if (!g) return null;
    if (!page) {
      g.fillStyle = "#000";
      g.fillRect(0, 0, out.width, out.height);
    }
    let drawn = 0;
    for (const { canvas, rect } of visible2) {
      try {
        g.imageSmoothingEnabled = getComputedStyle(canvas).imageRendering !== "pixelated";
        g.drawImage(canvas, (rect.left - left) * scale, (rect.top - top) * scale, rect.width * scale, rect.height * scale);
        drawn += 1;
      } catch {
      }
    }
    return drawn || page ? { shot: out, drawn } : null;
  }
  function drawLayer(g, width, height, layer) {
    if (!layer || layer.width < 1 || layer.height < 1) return false;
    try {
      g.drawImage(layer, 0, 0, width, height);
      return true;
    } catch {
      return false;
    }
  }
  function composePage(canvases, drawn, backdrop, overlay) {
    const out = document.createElement("canvas");
    out.width = canvases.width;
    out.height = canvases.height;
    const g = out.getContext("2d");
    if (!g) return drawn ? canvases : null;
    g.fillStyle = pageBackground();
    g.fillRect(0, 0, out.width, out.height);
    const under = drawLayer(g, out.width, out.height, backdrop);
    drawLayer(g, out.width, out.height, canvases);
    const over = drawLayer(g, out.width, out.height, overlay);
    return drawn || under || over ? out : null;
  }
  var OVERLAY_WAIT_MS = 3e3;
  function encode(canvas, max) {
    let source = canvas;
    for (let attempt = 0; attempt < 4; attempt++) {
      for (const quality of [0.72, 0.55, 0.4]) {
        let url = "";
        try {
          url = source.toDataURL("image/jpeg", quality);
        } catch {
          return "";
        }
        if (url.length <= max && url.startsWith("data:image/jpeg")) return url;
      }
      const smaller = document.createElement("canvas");
      smaller.width = Math.max(1, Math.round(source.width * 0.7));
      smaller.height = Math.max(1, Math.round(source.height * 0.7));
      const g = smaller.getContext("2d");
      if (!g) return "";
      g.drawImage(source, 0, 0, smaller.width, smaller.height);
      source = smaller;
    }
    return "";
  }
  var NOOP = { open() {
  }, close() {
  }, isOpen: () => false, breadcrumb() {
  }, dispose() {
  } };
  function installFeedback(options) {
    if (typeof window === "undefined" || typeof document === "undefined") return NOOP;
    const theme = { ...DEFAULT_THEME, ...options.theme ?? {} };
    const key = options.key ?? "KeyN";
    const gap = options.doubleTapMs ?? 400;
    let storage = null;
    try {
      storage = options.storage === void 0 ? window.localStorage : options.storage;
    } catch {
      storage = null;
    }
    const queue = createFeedbackQueue(storage ?? null, options.transport);
    const breadcrumbs = [];
    const errors = [];
    let access = null;
    let accessPending = null;
    let lastTap = -Infinity;
    let disposed = false;
    let host = null;
    let root = null;
    let panelOpen = false;
    let capturing = false;
    let closePanel = null;
    let panelKey = null;
    let toastTimer = 0;
    let lastCrashPrompt = -Infinity;
    const frames = new Float32Array(120);
    let frameAt = 0;
    let frameCount = 0;
    let lastFrame = 0;
    let raf = 0;
    const tick = (now) => {
      if (lastFrame) {
        frames[frameAt] = now - lastFrame;
        frameAt = (frameAt + 1) % frames.length;
        if (frameCount < frames.length) frameCount += 1;
      }
      lastFrame = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    function frameStats() {
      if (frameCount < 10) return null;
      let sum = 0;
      let worst = 0;
      for (let i = 0; i < frameCount; i++) {
        const dt = frames[i];
        sum += dt;
        if (dt > worst) worst = dt;
      }
      const mean = sum / frameCount;
      return { fps: Math.round(1e3 / mean), frameMs: Math.round(mean * 10) / 10, worstFrameMs: Math.round(worst) };
    }
    function checkAccess(force = false) {
      if (access && !force) return Promise.resolve(access);
      if (accessPending) return accessPending;
      accessPending = options.transport.access().catch((error) => ({ ok: false, reason: error instanceof HubSdkError ? error.code : "offline" })).then((result) => {
        accessPending = null;
        access = result.ok || result.reason !== "offline" ? result : null;
        if (result.ok) void queue.flush(result);
        return result;
      });
      return accessPending;
    }
    function mount() {
      const parent = document.fullscreenElement ?? document.body;
      if (host && root && host.parentNode === parent) return root;
      if (host) host.remove();
      host = document.createElement("div");
      host.setAttribute("data-hub-feedback", "");
      const shadow = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = css(theme);
      root = document.createElement("div");
      root.className = "root";
      shadow.append(style, root);
      parent.append(host);
      return root;
    }
    function el(tag, className, text) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== void 0) node.textContent = text;
      return node;
    }
    function toast(message, action, ms = 3200) {
      const parent = mount();
      parent.querySelector(".toast")?.remove();
      window.clearTimeout(toastTimer);
      const node = el("div", "toast");
      node.setAttribute("role", "status");
      node.append(el("span", void 0, message));
      if (action) {
        const button = el("button", void 0, action.label);
        button.type = "button";
        button.addEventListener("click", () => {
          node.remove();
          action.run();
        });
        node.append(button);
      }
      parent.append(node);
      toastTimer = window.setTimeout(() => node.remove(), ms);
    }
    function refusal(reason) {
      if (reason === "standalone") return "Feedback works when you play from the hub while signed in.";
      if (reason === "sign_in_required") return "Sign in to a hub account to send feedback.";
      if (reason === "offline") return "Cannot reach the hub right now. Try again in a moment.";
      return "Feedback is not available right now.";
    }
    function snapshot(source) {
      const now = /* @__PURE__ */ new Date();
      let context = {};
      try {
        context = options.context?.() ?? {};
      } catch (error) {
        context = { extra: { contextError: clip(error, 200) } };
      }
      const own = (() => {
        try {
          return (options.errors?.() ?? []).slice(-ERROR_MAX).map(describeError);
        } catch {
          return [];
        }
      })();
      const seen = /* @__PURE__ */ new Set();
      const allErrors = [...own, ...errors].filter((e) => {
        const k = String(e.message);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      const nav = navigator;
      const memory = performance.memory;
      let pads = 0;
      try {
        pads = (nav.getGamepads?.() ?? []).filter(Boolean).length;
      } catch {
        pads = 0;
      }
      const meta = {
        title: options.title,
        version: options.version ?? "",
        level: context.level ?? "",
        mode: context.mode ?? "",
        position: context.position ?? null,
        gameTime: typeof context.gameTime === "number" && Number.isFinite(context.gameTime) ? Math.round(context.gameTime * 100) / 100 : null,
        player: context.player ?? null,
        extra: context.extra ?? null,
        source,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? "",
        utcOffsetMinutes: -now.getTimezoneOffset(),
        sessionSeconds: Math.round(performance.now() / 1e3),
        perf: frameStats(),
        heapMb: memory ? Math.round(memory.usedJSHeapSize / 1048576) : null,
        page: location.pathname,
        viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 },
        userAgent: clip(nav.userAgent, 220),
        language: nav.language,
        input: { gamepads: pads, touch: nav.maxTouchPoints > 0 },
        fullscreen: !!document.fullscreenElement,
        errors: allErrors.slice(-ERROR_MAX),
        breadcrumbs: breadcrumbs.slice()
      };
      return { meta: fitFeedbackMeta(meta), clientTime: now.toISOString() };
    }
    function send(submission) {
      const author = queue.author(access);
      options.transport.submit(submission).then(
        (result) => toast(`Feedback sent · ${result.id}`),
        (error) => {
          if (retryable(error)) {
            toast(queue.add(submission, author) ? "Feedback saved. It will send when the hub is reachable." : refusal("offline"));
          } else {
            const code = error instanceof HubSdkError ? error.code : "";
            if (code === "sign_in_required" || code === "standalone") access = { ok: false, reason: code };
            toast(code === "rate_limited" ? "Too many notes in a short time. Try again in a few minutes." : refusal(code));
          }
        }
      );
    }
    function openPanel(source, shot, captured) {
      if (panelOpen || disposed) return;
      panelOpen = true;
      const previousFocus = document.activeElement;
      let token;
      try {
        if (document.pointerLockElement) document.exitPointerLock();
        token = options.pause ? options.pause() : false;
      } catch {
        token = false;
      }
      const running = token === false;
      captured.meta.paused = !running;
      const parent = mount();
      parent.querySelector(".toast")?.remove();
      const backdrop = el("div", "backdrop");
      const panel = el("div", "panel");
      panel.tabIndex = -1;
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
      panel.setAttribute("aria-label", `Feedback for ${options.title}`);
      const head = el("div", "head");
      head.append(el("div", "title", source === "crash" ? "Report a problem" : "Feedback"), el("div", "sub", running ? `${options.title} · game keeps running` : `${options.title} · paused`));
      panel.append(head);
      const message = el("div", "msg");
      message.setAttribute("aria-live", "polite");
      panel.append(message);
      let allowed = access?.ok === true;
      const selected = /* @__PURE__ */ new Set();
      if (source === "crash") selected.add("broke");
      const chips = el("div", "chips");
      const chipButtons = [];
      FEEDBACK_CATEGORIES.forEach((category, index) => {
        const chip = el("button", "chip");
        chip.type = "button";
        chip.setAttribute("aria-pressed", String(selected.has(category.id)));
        chip.append(el("kbd", void 0, String(index + 1)), el("span", void 0, category.label));
        chip.addEventListener("click", () => toggle(index));
        chipButtons.push(chip);
        chips.append(chip);
      });
      panel.append(chips);
      function toggle(index) {
        const category = FEEDBACK_CATEGORIES[index];
        const chip = chipButtons[index];
        if (!category || !chip) return;
        if (selected.has(category.id)) selected.delete(category.id);
        else selected.add(category.id);
        chip.setAttribute("aria-pressed", String(selected.has(category.id)));
        if (allowed) message.textContent = "";
      }
      const note = el("textarea");
      note.maxLength = FEEDBACK_NOTE_MAX;
      note.placeholder = "Optional note (Tab to type)";
      note.setAttribute("aria-label", "Note");
      panel.append(note);
      const strokes = [];
      let drawing = false;
      let drawMode = false;
      let preview = null;
      const repaint = () => {
        if (!preview || !shot) return;
        const g = preview.getContext("2d");
        if (!g) return;
        g.drawImage(shot, 0, 0);
        g.lineWidth = Math.max(3, preview.width / 220);
        g.lineCap = "round";
        g.lineJoin = "round";
        g.strokeStyle = "#ff3b30";
        for (const stroke of strokes) {
          g.beginPath();
          for (let i = 0; i < stroke.points.length; i += 2) {
            if (i === 0) g.moveTo(stroke.points[i], stroke.points[i + 1]);
            else g.lineTo(stroke.points[i], stroke.points[i + 1]);
          }
          if (stroke.points.length === 2) g.lineTo(stroke.points[0] + 0.1, stroke.points[1]);
          g.stroke();
        }
      };
      if (shot) {
        const wrap = el("div", "shot");
        preview = el("canvas");
        preview.width = shot.width;
        preview.height = shot.height;
        wrap.append(preview);
        const point = (event) => {
          const r = preview.getBoundingClientRect();
          return [(event.clientX - r.left) / r.width * preview.width, (event.clientY - r.top) / r.height * preview.height];
        };
        preview.addEventListener("pointerdown", (event) => {
          if (!drawMode) return;
          drawing = true;
          preview.setPointerCapture(event.pointerId);
          strokes.push({ points: point(event) });
          repaint();
        });
        preview.addEventListener("pointermove", (event) => {
          if (!drawing) return;
          strokes[strokes.length - 1].points.push(...point(event));
          repaint();
        });
        const stop = () => {
          drawing = false;
        };
        preview.addEventListener("pointerup", stop);
        preview.addEventListener("pointercancel", stop);
        const bar = el("div", "shotbar");
        const tools = el("div", "tools");
        const draw = el("button", "mini", "Draw on it");
        draw.type = "button";
        draw.setAttribute("aria-pressed", "false");
        draw.addEventListener("click", () => {
          drawMode = !drawMode;
          draw.setAttribute("aria-pressed", String(drawMode));
          wrap.classList.toggle("draw", drawMode);
        });
        const undo = el("button", "mini", "Undo");
        undo.type = "button";
        undo.addEventListener("click", () => {
          strokes.pop();
          repaint();
        });
        tools.append(draw, undo);
        bar.append(el("span", void 0, "Screenshot from just before this window"), tools);
        panel.append(wrap, bar);
        repaint();
      }
      const foot = el("div", "foot");
      const actions = el("div", "actions");
      const cancel = el("button", "btn", "Close");
      cancel.type = "button";
      const submit = el("button", "btn primary", "Send");
      submit.type = "button";
      actions.append(cancel, submit);
      const hint = el("div", "hint", HINT_KEYS);
      const sendInNote = /Mac/i.test(navigator.userAgent) ? "⌘ Enter" : "Ctrl+Enter";
      note.addEventListener("focus", () => {
        hint.textContent = `${sendInNote} send · Esc close`;
      });
      note.addEventListener("blur", () => {
        hint.textContent = HINT_KEYS;
      });
      foot.append(hint, actions);
      panel.append(foot);
      backdrop.append(panel);
      parent.append(backdrop);
      panel.focus({ preventScroll: true });
      if (!allowed) {
        submit.disabled = true;
        message.textContent = "Checking your hub sign-in…";
        void checkAccess(true).then((result) => {
          if (!panelOpen) return;
          allowed = result.ok;
          submit.disabled = !result.ok;
          message.textContent = result.ok ? "" : refusal(result.reason);
          message.classList.toggle("bad", !result.ok);
        });
      }
      const close = () => {
        if (!panelOpen) return;
        panelOpen = false;
        closePanel = null;
        panelKey = null;
        backdrop.remove();
        lastFrame = 0;
        try {
          previousFocus?.focus?.({ preventScroll: true });
        } catch {
        }
        try {
          if (!running) options.resume?.(token);
        } finally {
          options.onClose?.();
        }
      };
      closePanel = close;
      const doSubmit = () => {
        if (!allowed || submit.disabled) return;
        const text = note.value.trim();
        if (!selected.size && !text) {
          message.textContent = "Pick an option or write a note.";
          message.classList.add("bad");
          message.scrollIntoView({ block: "nearest" });
          return;
        }
        const image = preview ? encode(preview, FEEDBACK_IMAGE_MAX) : "";
        if (strokes.length) captured.meta.annotated = true;
        const submission = {
          categories: FEEDBACK_CATEGORIES.map((c) => c.id).filter((id) => selected.has(id)),
          note: text.slice(0, FEEDBACK_NOTE_MAX),
          image,
          clientTime: captured.clientTime,
          source,
          meta: captured.meta
        };
        close();
        send(submission);
      };
      cancel.addEventListener("click", close);
      submit.addEventListener("click", doSubmit);
      backdrop.addEventListener("pointerdown", (event) => {
        if (event.target === backdrop) close();
      });
      panelKey = (event) => {
        const typing = event.composedPath()[0] === note;
        if (event.type !== "keydown") return;
        if (event.key === "Escape") {
          event.preventDefault();
          close();
        } else if (event.key === "Enter" && (!typing || event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          doSubmit();
        } else if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey && /^[1-7]$/.test(event.key)) {
          event.preventDefault();
          toggle(Number(event.key) - 1);
        } else if (event.key === "Tab") {
          const focusable = [...chipButtons, note, ...Array.from(panel.querySelectorAll(".mini, .btn"))].filter((n) => !n.disabled);
          const current = focusable.indexOf(event.composedPath()[0]);
          const next = current < 0 ? event.shiftKey ? focusable.length - 1 : chipButtons.length : (current + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
          event.preventDefault();
          focusable[next]?.focus();
        }
      };
      options.onOpen?.();
    }
    function begin(source) {
      if (panelOpen || capturing || disposed) return;
      if (access && !access.ok) {
        toast(refusal(access.reason));
        if (access.reason !== "standalone") void checkAccess(true);
        return;
      }
      capturing = true;
      const captured = snapshot(source);
      let done = false;
      const run = () => {
        if (done) return;
        done = true;
        const page = options.overlay !== false;
        let capture = null;
        let list = [];
        try {
          options.beforeCapture?.();
          list = options.canvases?.() ?? Array.from(document.querySelectorAll("canvas"));
          capture = captureCanvases(list, 960, page);
        } catch {
          capture = null;
        }
        if (!page || !capture) {
          capturing = false;
          openPanel(source, capture?.shot ?? null, captured);
          return;
        }
        const { shot, drawn } = capture;
        try {
          shot.getContext("2d")?.getImageData(0, 0, 1, 1);
        } catch {
        }
        let finished = false;
        const finish = (layers) => {
          if (finished) return;
          finished = true;
          capturing = false;
          openPanel(source, composePage(shot, drawn, layers[0], layers[1]), captured);
        };
        const timer = window.setTimeout(() => finish([null, null]), OVERLAY_WAIT_MS);
        const own = typeof options.overlay === "function" ? options.overlay : null;
        const drawHtml = own ?? (() => capturePage(document.body, [...list, ...host ? [host] : []], 960, OVERLAY_WAIT_MS));
        const drawBackdrop = own ? () => null : () => captureBackdrop(document.body, 960, OVERLAY_WAIT_MS);
        Promise.all([
          Promise.resolve().then(() => drawBackdrop()).catch(() => null),
          Promise.resolve().then(() => drawHtml()).catch(() => null)
        ]).then((layers) => {
          window.clearTimeout(timer);
          finish([layers[0] ?? null, layers[1] ?? null]);
        });
      };
      requestAnimationFrame(run);
      window.setTimeout(run, 250);
    }
    function editable(target) {
      const node = target;
      if (!node || typeof node.tagName !== "string") return false;
      if (node.isContentEditable) return true;
      if (node.tagName === "TEXTAREA" || node.tagName === "SELECT") return true;
      if (node.tagName !== "INPUT") return false;
      const type = node.type;
      return !["button", "checkbox", "radio", "range", "submit", "reset", "color", "file"].includes(type);
    }
    const onKey = (event) => {
      if (panelOpen) {
        event.stopImmediatePropagation();
        panelKey?.(event);
        return;
      }
      if (event.code !== key || event.ctrlKey || event.metaKey || event.altKey) return;
      if (editable(event.composedPath()[0] ?? event.target)) return;
      try {
        if (options.enabled && !options.enabled()) return;
      } catch {
        return;
      }
      event.stopImmediatePropagation();
      event.preventDefault();
      if (event.type !== "keydown" || event.repeat) return;
      const now = performance.now();
      if (now - lastTap <= gap) {
        lastTap = -Infinity;
        begin("manual");
      } else {
        lastTap = now;
      }
    };
    const onError = (event) => {
      const reason = "reason" in event ? event.reason : event.error ?? event.message;
      const entry = describeError(reason);
      entry.at = Math.round(performance.now());
      if ("filename" in event && event.filename) entry.where = `${clip(event.filename.split("/").pop() ?? "", 80)}:${event.lineno}`;
      errors.push(entry);
      if (errors.length > ERROR_MAX) errors.shift();
      if (options.crashPrompt === false || panelOpen || disposed) return;
      const now = performance.now();
      if (now - lastCrashPrompt < 6e4) return;
      lastCrashPrompt = now;
      void checkAccess().then((result) => {
        if (result.ok && !panelOpen && !disposed) toast("Something went wrong.", { label: "Send report", run: () => begin("crash") }, 9e3);
      });
    };
    const onOnline = () => void queue.flush();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("keypress", onKey, true);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onError);
    window.addEventListener("online", onOnline);
    const warm = window.setTimeout(() => {
      void checkAccess();
      if (options.overlay === void 0) loadPageShot().catch(() => void 0);
    }, 4e3);
    return {
      open(source = "manual") {
        begin(source);
      },
      close() {
        closePanel?.();
      },
      isOpen: () => panelOpen,
      breadcrumb(type, data) {
        breadcrumbs.push({ t: Math.round(performance.now()), type: clip(type, 48), ...data ? { data } : {} });
        if (breadcrumbs.length > BREADCRUMB_MAX) breadcrumbs.shift();
      },
      dispose() {
        if (disposed) return;
        closePanel?.();
        disposed = true;
        cancelAnimationFrame(raf);
        window.clearTimeout(warm);
        window.clearTimeout(toastTimer);
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("keyup", onKey, true);
        window.removeEventListener("keypress", onKey, true);
        window.removeEventListener("error", onError);
        window.removeEventListener("unhandledrejection", onError);
        window.removeEventListener("online", onOnline);
        host?.remove();
        host = null;
        root = null;
      }
    };
  }
  return __toCommonJS(index_exports);
})();
/*! modern-screenshot 4.7.0, https://www.npmjs.com/package/modern-screenshot
 * dist/index.mjs, unmodified below this comment. Vendored into @metaverse/hub-sdk for the
 * feedback screenshot (src/feedback.ts). License:
 *
 * The MIT License (MIT)
 *
 * Copyright (c) 2021-present wxm
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE. */
