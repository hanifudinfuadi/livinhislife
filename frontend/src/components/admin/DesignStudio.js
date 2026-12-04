import React, { useEffect, useRef, useState } from 'react';
import './DesignStudio.css';

const API_URL = (typeof window !== 'undefined' ? window.location.origin : '');
const SESSION_KEY = 'hanif.design.session';

const KINDS = [
  { id: 'logo', icon: '💠', label: 'Logo' },
  { id: 'poster', icon: '🖼️', label: 'Poster' },
  { id: 'banner', icon: '📐', label: 'Banner' },
  { id: 'social', icon: '📱', label: 'Sosmed' },
  { id: 'identity', icon: '🎨', label: 'Identitas' },
  { id: 'ui', icon: '🧩', label: 'UI' },
  { id: 'mockup', icon: '📦', label: 'Mockup' },
  { id: 'custom', icon: '✨', label: 'Bebas' },
];

const QUICK_BRIEFS = [
  { label: 'Logo minimalist untuk brand kopi', kind: 'logo', brief: 'Buat logo minimalist untuk brand kopi bernama "Seduh". Palet hangat, gaya flat modern, cocok untuk cangkir dan kemasan.' },
  { label: 'Poster promosi acara sastra', kind: 'poster', brief: 'Buat poster promosi acara bedah buku dengan tema "Suara Kecil". Gaya tipografis, kuat secara visual, ada ruang untuk tanggal & lokasi.' },
  { label: 'Banner header website portofolio', kind: 'banner', brief: 'Buat banner header untuk website portofolio penulis. Nuansa tenang, elegan, dan fokus pada nama besar di tengah.' },
  { label: 'Templat feed Instagram edukatif', kind: 'social', brief: 'Buat templat feed Instagram edukatif tentang menulis. Ada judul, nomor bagian, dan ruang gambar.' },
  { label: 'Identitas visual brand lokal', kind: 'identity', brief: 'Buat identitas visual brand lokal: palet warna, font pairing, dan aturan penggunaan logo.' },
];

/* Sanitasi ringan: blok script/eksternal resource di dalam SVG dari model. */
const sanitizeSvg = (svg) => {
  if (!svg) return '';
  let out = String(svg);
  out = out.replace(/<script[\s\S]*?<\/script>/gi, '');
  out = out.replace(/\son\w+\s*=\s*"[^"]*"/gi, '');
  out = out.replace(/\son\w+\s*=\s*'[^']*'/gi, '');
  out = out.replace(/(href|xlink:href)\s*=\s*"(?!#)[^"]*"/gi, '');
  out = out.replace(/(href|xlink:href)\s*=\s*'(?!#)[^']*'/gi, '');
  return out;
};

/* Ekstrak elemen SVG untuk layer panel */
const extractLayers = (svg) => {
  if (!svg) return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(svg, 'image/svg+xml');
  const layers = [];
  let layerId = 0;
  
  const processNode = (node, parentId = null, depth = 0) => {
    if (node.nodeType === 1) { // Element node
      const tagName = node.tagName.toLowerCase();
      const isVisible = node.style.display !== 'none' && node.getAttribute('visibility') !== 'hidden';
      const opacity = node.getAttribute('opacity') || node.style.opacity || 1;
      
      // Skip invisible/empty groups
      if (tagName === 'g' && node.children.length === 0) return;
      
      // Add data-layer-id for reliable matching later
      const currentLayerId = `layer-${layerId++}`;
      node.setAttribute('data-layer-id', currentLayerId);
      
      const layer = {
        id: currentLayerId,
        name: node.getAttribute('id') || node.getAttribute('class') || tagName,
        tagName,
        type: getLayerType(tagName, node),
        visible: isVisible,
        locked: false,
        opacity: parseFloat(opacity),
        transform: node.getAttribute('transform') || '',
        fill: node.getAttribute('fill') || node.style.fill || 'none',
        stroke: node.getAttribute('stroke') || node.style.stroke || 'none',
        strokeWidth: node.getAttribute('stroke-width') || node.style.strokeWidth || '',
        fontSize: node.getAttribute('font-size') || node.style.fontSize || '',
        fontFamily: node.getAttribute('font-family') || node.style.fontFamily || '',
        fontWeight: node.getAttribute('font-weight') || node.style.fontWeight || '',
        textContent: (tagName === 'text' || tagName === 'tspan') ? node.textContent?.trim() : '',
        children: [],
        node, // Keep reference for direct manipulation
      };
      
      // Process children
      Array.from(node.children).forEach(child => {
        const childLayer = processNode(child, layer.id, depth + 1);
        if (childLayer) layer.children.push(childLayer);
      });
      
      if (parentId) {
        return layer;
      }
      layers.push(layer);
    }
    return null;
  };
  
  Array.from(doc.documentElement.children).forEach(child => {
    const layer = processNode(child);
    if (layer) layers.push(layer);
  });
  
  // Return both layers and the modified doc for serialization
  const serializer = new XMLSerializer();
  const modifiedSvg = serializer.serializeToString(doc.documentElement);
  return { layers, modifiedSvg };
};

const getLayerType = (tagName, node) => {
  if (tagName === 'text') return 'text';
  if (tagName === 'path') return 'path';
  if (tagName === 'rect') return 'shape';
  if (tagName === 'circle') return 'shape';
  if (tagName === 'ellipse') return 'shape';
  if (tagName === 'polygon') return 'shape';
  if (tagName === 'line') return 'line';
  if (tagName === 'polyline') return 'line';
  if (tagName === 'g') return 'group';
  if (tagName === 'image') return 'image';
  if (tagName === 'defs') return 'defs';
  if (tagName === 'linearGradient' || tagName === 'radialGradient') return 'gradient';
  if (tagName === 'stop') return 'gradient-stop';
  return 'element';
};

const FONT_OPTIONS = [
  { value: 'system-ui, sans-serif', label: 'System UI' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: '"Times New Roman", serif', label: 'Times New Roman' },
  { value: '"Helvetica Neue", Helvetica, Arial, sans-serif', label: 'Helvetica' },
  { value: '"Segoe UI", Tahoma, Geneva, Verdana, sans-serif', label: 'Segoe UI' },
  { value: '"Roboto", sans-serif', label: 'Roboto' },
  { value: '"Inter", sans-serif', label: 'Inter' },
  { value: '"Poppins", sans-serif', label: 'Poppins' },
  { value: '"Montserrat", sans-serif', label: 'Montserrat' },
  { value: '"Playfair Display", serif', label: 'Playfair Display' },
  { value: '"Merriweather", serif', label: 'Merriweather' },
  { value: '"Lora", serif', label: 'Lora' },
];

// Tool definitions
const TOOLS = [
  { id: 'move', icon: '⌘', label: 'Move Tool (V)', shortcut: 'V', cursor: 'move' },
  { id: 'select', icon: '□', label: 'Rectangular Marquee (M)', shortcut: 'M', cursor: 'crosshair' },
  { id: 'lasso', icon: '⟋', label: 'Lasso Tool (L)', shortcut: 'L', cursor: 'crosshair' },
  { id: 'magicwand', icon: '✦', label: 'Magic Wand (W)', shortcut: 'W', cursor: 'crosshair' },
  { id: 'crop', icon: '⤢', label: 'Crop Tool (C)', shortcut: 'C', cursor: 'crosshair' },
  { id: 'eyedropper', icon: '💧', label: 'Eyedropper (I)', shortcut: 'I', cursor: 'crosshair' },
  { id: 'brush', icon: '✎', label: 'Brush Tool (B)', shortcut: 'B', cursor: 'crosshair' },
  { id: 'eraser', icon: '🧽', label: 'Eraser (E)', shortcut: 'E', cursor: 'cell' },
  { id: 'text', icon: 'T', label: 'Type Tool (T)', shortcut: 'T', cursor: 'text' },
  { id: 'shape', icon: '○', label: 'Shape Tool (U)', shortcut: 'U', cursor: 'crosshair' },
  { id: 'pen', icon: '✒', label: 'Pen Tool (P)', shortcut: 'P', cursor: 'crosshair' },
  { id: 'hand', icon: '☜', label: 'Hand Tool (H)', shortcut: 'H', cursor: 'grab' },
  { id: 'zoom', icon: '🔍', label: 'Zoom Tool (Z)', shortcut: 'Z', cursor: 'zoom-in' },
];

// Panel definitions
const PANELS = [
  { id: 'layers', icon: '☰', label: 'Layers', defaultOpen: true },
  { id: 'properties', icon: '⚙', label: 'Properties', defaultOpen: true },
  { id: 'color', icon: '🎨', label: 'Color', defaultOpen: false },
  { id: 'swatches', icon: '■', label: 'Swatches', defaultOpen: false },
  { id: 'styles', icon: '✨', label: 'Styles', defaultOpen: false },
  { id: 'history', icon: '↺', label: 'History', defaultOpen: false },
  { id: 'libraries', icon: '📚', label: 'Libraries', defaultOpen: false },
];

const DesignWorkspace = ({ design, onSave, onClose, originalSvg }) => {
  const [layers, setLayers] = useState([]);
  const [selectedLayerIds, setSelectedLayerIds] = useState([]);
  const [activeTool, setActiveTool] = useState('move');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panels, setPanels] = useState(PANELS.map(p => ({ ...p, open: p.defaultOpen })));
  const [colorFill, setColorFill] = useState('#000000');
  const [colorStroke, setColorStroke] = useState('#ffffff00');
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [showGrid, setShowGrid] = useState(false);
  const [showRulers, setShowRulers] = useState(false);
  const [activeMenu, setActiveMenu] = useState(null);
  const [optionBar, setOptionBar] = useState({});
  
  const canvasRef = useRef(null);
  const svgRef = useRef(null);
  const containerRef = useRef(null);

  // Initialize layers from SVG
  useEffect(() => {
    if (design?.svg) {
      const extracted = extractLayers(design.svg);
      setLayers(extracted.layers);
      if (extracted.layers.length > 0) {
        setSelectedLayerIds([extracted.layers[0].id]);
      }
      // Initialize history with the modified SVG (with data-layer-id attributes)
      setHistory([extracted.modifiedSvg]);
      setHistoryIndex(0);
    }
  }, [design]);

  // Get selected layer
  const selectedLayer = layers.find(l => selectedLayerIds.includes(l.id));
  
  // Flatten layers for rendering
  const flattenLayers = (layers) => {
    const flat = [];
    const flatten = (ls, depth = 0) => {
      ls.forEach(l => {
        flat.push({ ...l, depth });
        if (l.children.length > 0) flatten(l.children, depth + 1);
      });
    };
    flatten(layers);
    return flat;
  };
  
  const flatLayers = flattenLayers(layers);

  // Update layer in SVG
  const updateLayerInSvg = (layerId, updates) => {
    setLayers(prev => prev.map(l => {
      if (l.id === layerId) return { ...l, ...updates };
      if (l.children.length > 0) return { ...l, children: l.children.map(c => c.id === layerId ? { ...c, ...updates } : c) };
      return l;
    }));
    // Save to history after a short delay (debounced)
    setTimeout(() => {
      const newSvg = applyLayersToSvg();
      saveToHistory(newSvg);
    }, 0);
  };

  // Apply all layer changes to SVG
  const applyLayersToSvg = () => {
    if (!design?.svg) return originalSvg;
    const parser = new DOMParser();
    // Use the current SVG from history (which has data-layer-id attributes)
    const currentSvg = history[historyIndex] || design.svg;
    const doc = parser.parseFromString(currentSvg, 'image/svg+xml');
    
    flatLayers.forEach(layer => {
      // Find node by data-layer-id attribute (reliable matching)
      const node = doc.querySelector(`[data-layer-id="${layer.id}"]`);
      if (node) {
        if (layer.fill !== undefined && layer.fill !== 'none') node.setAttribute('fill', layer.fill);
        if (layer.stroke !== undefined && layer.stroke !== 'none') node.setAttribute('stroke', layer.stroke);
        if (layer.strokeWidth !== undefined) node.setAttribute('stroke-width', layer.strokeWidth);
        if (layer.opacity !== undefined) node.setAttribute('opacity', layer.opacity);
        if (layer.transform !== undefined) node.setAttribute('transform', layer.transform);
        if (layer.fontSize !== undefined) node.setAttribute('font-size', layer.fontSize);
        if (layer.fontFamily !== undefined) node.setAttribute('font-family', layer.fontFamily);
        if (layer.fontWeight !== undefined) node.setAttribute('font-weight', layer.fontWeight);
        if (layer.textContent !== undefined && (layer.tagName === 'text' || layer.tagName === 'tspan')) {
          node.textContent = layer.textContent;
        }
        if (layer.visible === false) node.style.display = 'none';
        else node.style.display = '';
      }
    });
    
    const serializer = new XMLSerializer();
    return serializer.serializeToString(doc.documentElement);
  };

  // Save to history
  const saveToHistory = (svg) => {
    setHistory(prev => {
      const newHistory = prev.slice(0, historyIndex + 1);
      newHistory.push(svg);
      if (newHistory.length > 50) newHistory.shift();
      return newHistory;
    });
    setHistoryIndex(prev => Math.min(prev + 1, 49));
  };

  // Undo/Redo
  const undo = () => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      // Would need to parse SVG back to layers - simplified for now
    }
  };
  
  const redo = () => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
    }
  };

  // Canvas interactions
  const handleWheel = (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      setZoom(prev => Math.max(0.1, Math.min(5, prev - e.deltaY * 0.001)));
    } else {
      setPan(prev => ({ x: prev.x - e.deltaX, y: prev.y - e.deltaY }));
    }
  };

  const handleMouseDown = (e) => {
    if (activeTool === 'hand' || (e.button === 1) || (e.button === 0 && e.altKey)) {
      // Pan mode
      const startX = e.clientX - pan.x;
      const startY = e.clientY - pan.y;
      const moveHandler = (e) => {
        setPan({ x: e.clientX - startX, y: e.clientY - startY });
      };
      const upHandler = () => {
        window.removeEventListener('mousemove', moveHandler);
        window.removeEventListener('mouseup', upHandler);
      };
      window.addEventListener('mousemove', moveHandler);
      window.addEventListener('mouseup', upHandler);
    }
  };

  // Tool handlers
  const handleToolSelect = (toolId) => {
    setActiveTool(toolId);
    // Update option bar based on tool
    setOptionBar(getToolOptions(toolId));
  };

  const getToolOptions = (toolId) => {
    const options = {
      move: { autoSelect: true, showTransform: true, align: 'center' },
      select: { mode: 'new', feather: 0, antiAlias: true },
      text: { fontFamily: 'system-ui, sans-serif', fontSize: 16, fontWeight: 'normal', color: '#000000', align: 'left' },
      shape: { shapeType: 'rect', fill: colorFill, stroke: colorStroke, strokeWidth: 1, radius: 0 },
      brush: { size: 10, hardness: 50, opacity: 100, flow: 100 },
      pen: { mode: 'path', curvature: 0 },
    };
    return options[toolId] || {};
  };

  // Layer operations
  const toggleLayerVisibility = (layerId) => {
    updateLayerInSvg(layerId, { visible: !selectedLayer?.visible });
  };

  const toggleLayerLock = (layerId) => {
    updateLayerInSvg(layerId, { locked: !selectedLayer?.locked });
  };

  const deleteLayer = (layerId) => {
    setLayers(prev => prev.filter(l => l.id !== layerId));
    setSelectedLayerIds(prev => prev.filter(id => id !== layerId));
  };

  const duplicateLayer = (layerId) => {
    // Would need deep clone - simplified
  };

  const addNewLayer = (type = 'group') => {
    const newLayer = {
      id: `layer-${Date.now()}`,
      name: `Layer ${layers.length + 1}`,
      tagName: 'g',
      type: 'group',
      visible: true,
      locked: false,
      opacity: 1,
      children: [],
    };
    setLayers(prev => [...prev, newLayer]);
    setSelectedLayerIds([newLayer.id]);
  };

  // Panel toggle
  const togglePanel = (panelId) => {
    setPanels(prev => prev.map(p => p.id === panelId ? { ...p, open: !p.open } : p));
  };

  // Reset panels to default
  const resetWorkspace = () => {
    setPanels(PANELS.map(p => ({ ...p, open: p.defaultOpen })));
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setShowGrid(false);
    setShowRulers(false);
  };

  // Export
  const exportSvg = () => {
    const updatedSvg = applyLayersToSvg();
    const blob = new Blob([updatedSvg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(design.title || 'desain').replace(/[^\w-]+/g, '-').toLowerCase()}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = () => {
    const finalSvg = applyLayersToSvg();
    onSave({ ...design, svg: finalSvg });
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      
      // Tool shortcuts
      const tool = TOOLS.find(t => t.shortcut.toLowerCase() === e.key.toLowerCase());
      if (tool && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleToolSelect(tool.id);
        return;
      }
      
      // Ctrl/Cmd shortcuts
      if (e.ctrlKey || e.metaKey) {
        switch (e.key.toLowerCase()) {
          case 'z':
            e.preventDefault();
            if (e.shiftKey) redo(); else undo();
            break;
          case 's':
            e.preventDefault();
            handleSave();
            break;
          case 'g':
            e.preventDefault();
            setShowGrid(!showGrid);
            break;
          case 'r':
            e.preventDefault();
            setShowRulers(!showRulers);
            break;
          case '0':
            e.preventDefault();
            setZoom(1);
            setPan({ x: 0, y: 0 });
            break;
          case '+':
          case '=':
            e.preventDefault();
            setZoom(prev => Math.min(5, prev + 0.25));
            break;
          case '-':
            e.preventDefault();
            setZoom(prev => Math.max(0.1, prev - 0.25));
            break;
        }
      }
      
      // Delete key
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedLayerIds.length > 0) {
          e.preventDefault();
          selectedLayerIds.forEach(deleteLayer);
        }
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTool, selectedLayerIds, showGrid, showRulers, zoom, historyIndex]);

  // Close menus on click outside
  useEffect(() => {
    const handleClick = () => setActiveMenu(null);
    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, []);

  const menuBar = [
    {
      label: 'File',
      items: [
        { label: 'New', shortcut: 'Ctrl+N', action: () => onClose() },
        { label: 'Open...', shortcut: 'Ctrl+O', action: () => {} },
        { type: 'separator' },
        { label: 'Save', shortcut: 'Ctrl+S', action: handleSave },
        { label: 'Save As...', shortcut: 'Ctrl+Shift+S', action: () => {} },
        { type: 'separator' },
        { label: 'Export', shortcut: 'Ctrl+E', action: exportSvg },
        { type: 'separator' },
        { label: 'Close', shortcut: 'Ctrl+W', action: onClose },
      ]
    },
    {
      label: 'Edit',
      items: [
        { label: 'Undo', shortcut: 'Ctrl+Z', action: undo, disabled: historyIndex <= 0 },
        { label: 'Redo', shortcut: 'Ctrl+Shift+Z', action: redo, disabled: historyIndex >= history.length - 1 },
        { type: 'separator' },
        { label: 'Cut', shortcut: 'Ctrl+X', action: () => {} },
        { label: 'Copy', shortcut: 'Ctrl+C', action: () => {} },
        { label: 'Paste', shortcut: 'Ctrl+V', action: () => {} },
        { type: 'separator' },
        { label: 'Free Transform', shortcut: 'Ctrl+T', action: () => {} },
      ]
    },
    {
      label: 'Layer',
      items: [
        { label: 'New Layer', shortcut: 'Ctrl+Shift+N', action: () => addNewLayer() },
        { label: 'Duplicate Layer', shortcut: 'Ctrl+J', action: () => selectedLayer && duplicateLayer(selectedLayer.id), disabled: !selectedLayer },
        { label: 'Delete Layer', shortcut: 'Del', action: () => selectedLayerIds.forEach(deleteLayer), disabled: selectedLayerIds.length === 0 },
        { type: 'separator' },
        { label: 'Layer Style', action: () => {} },
        { label: 'Rasterize', action: () => {} },
        { type: 'separator' },
        { label: 'Merge Down', shortcut: 'Ctrl+E', action: () => {} },
        { label: 'Merge Visible', shortcut: 'Ctrl+Shift+E', action: () => {} },
        { label: 'Flatten Image', action: () => {} },
      ]
    },
    {
      label: 'Select',
      items: [
        { label: 'All', shortcut: 'Ctrl+A', action: () => {} },
        { label: 'Deselect', shortcut: 'Ctrl+D', action: () => setSelectedLayerIds([]) },
        { label: 'Reselect', shortcut: 'Ctrl+Shift+D', action: () => {} },
        { type: 'separator' },
        { label: 'Inverse', shortcut: 'Ctrl+Shift+I', action: () => {} },
        { type: 'separator' },
        { label: 'Color Range...', action: () => {} },
      ]
    },
    {
      label: 'Filter',
      items: [
        { label: 'Blur', action: () => {} },
        { label: 'Sharpen', action: () => {} },
        { label: 'Noise', action: () => {} },
        { type: 'separator' },
        { label: 'Filter Gallery...', action: () => {} },
      ]
    },
    {
      label: 'View',
      items: [
        { label: 'Zoom In', shortcut: 'Ctrl++', action: () => setZoom(prev => Math.min(5, prev + 0.25)) },
        { label: 'Zoom Out', shortcut: 'Ctrl+-', action: () => setZoom(prev => Math.max(0.1, prev - 0.25)) },
        { label: 'Actual Size', shortcut: 'Ctrl+1', action: () => { setZoom(1); setPan({ x: 0, y: 0 }); } },
        { label: 'Fit on Screen', shortcut: 'Ctrl+0', action: () => { setZoom(1); setPan({ x: 0, y: 0 }); } },
        { type: 'separator' },
        { label: 'Grid', checked: showGrid, action: () => setShowGrid(!showGrid) },
        { label: 'Rulers', checked: showRulers, action: () => setShowRulers(!showRulers) },
        { label: 'Guides', action: () => {} },
        { type: 'separator' },
        { label: 'Reset Workspace', action: resetWorkspace },
      ]
    },
    {
      label: 'Window',
      items: PANELS.map(p => ({
        label: p.label,
        checked: panels.find(pn => pn.id === p.id)?.open,
        action: () => togglePanel(p.id),
      })),
    },
    {
      label: 'Help',
      items: [
        { label: 'Keyboard Shortcuts', action: () => {} },
        { label: 'Documentation', action: () => {} },
        { type: 'separator' },
        { label: 'About Design Studio', action: () => {} },
      ]
    },
  ];

  return (
    <div className="ds-workspace" onClick={() => setActiveMenu(null)}>
      {/* Menu Bar */}
      <div className="ds-menu-bar" onClick={e => e.stopPropagation()}>
        {menuBar.map((menu, idx) => (
          <div key={idx} className="ds-menu">
            <button
              type="button"
              className={`ds-menu-title ${activeMenu === idx ? 'active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setActiveMenu(activeMenu === idx ? null : idx);
              }}
            >
              {menu.label}
            </button>
            {activeMenu === idx && (
              <div className="ds-menu-dropdown">
                {menu.items.map((item, i) => (
                  <div key={i} className={item.type === 'separator' ? 'ds-menu-separator' : 'ds-menu-item'}>
                    {item.type !== 'separator' && (
                      <button
                        type="button"
                        className={`ds-menu-btn ${item.disabled ? 'disabled' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!item.disabled && item.action) item.action();
                          setActiveMenu(null);
                        }}
                        disabled={item.disabled}
                      >
                        <span className="ds-menu-label">{item.label}</span>
                        {item.shortcut && <span className="ds-menu-shortcut">{item.shortcut}</span>}
                        {item.checked && <span className="ds-menu-check">✓</span>}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        <div className="ds-menu-spacer" />
        <div className="ds-menu-status">
          <span>Doc: {design?.title || 'Untitled'}</span>
          <span className="ds-zoom-display">{Math.round(zoom * 100)}%</span>
        </div>
      </div>

      {/* Option Bar */}
      <div className="ds-option-bar">
        <div className="ds-option-tool-info">
          <span className="ds-tool-icon">{TOOLS.find(t => t.id === activeTool)?.icon}</span>
          <span className="ds-tool-name">{TOOLS.find(t => t.id === activeTool)?.label}</span>
        </div>
        <div className="ds-option-controls">
          {activeTool === 'text' && (
            <>
              <select className="ds-opt-select" value={optionBar.fontFamily} onChange={e => setOptionBar({...optionBar, fontFamily: e.target.value})}>
                {FONT_OPTIONS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
              </select>
              <input type="number" className="ds-opt-input" value={optionBar.fontSize} onChange={e => setOptionBar({...optionBar, fontSize: parseInt(e.target.value)})} min="6" max="200" />
              <select className="ds-opt-select" value={optionBar.fontWeight} onChange={e => setOptionBar({...optionBar, fontWeight: e.target.value})}>
                <option value="normal">Normal</option>
                <option value="bold">Bold</option>
                <option value="100">Thin</option>
                <option value="300">Light</option>
                <option value="500">Medium</option>
                <option value="600">Semi-bold</option>
                <option value="700">Bold</option>
                <option value="900">Black</option>
              </select>
              <input type="color" className="ds-opt-color" value={optionBar.color} onChange={e => setOptionBar({...optionBar, color: e.target.value})} />
              <select className="ds-opt-select" value={optionBar.align} onChange={e => setOptionBar({...optionBar, align: e.target.value})}>
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </>
          )}
          {activeTool === 'shape' && (
            <>
              <select className="ds-opt-select" value={optionBar.shapeType} onChange={e => setOptionBar({...optionBar, shapeType: e.target.value})}>
                <option value="rect">Rectangle</option>
                <option value="circle">Ellipse</option>
                <option value="polygon">Polygon</option>
                <option value="line">Line</option>
                <option value="custom">Custom</option>
              </select>
              <input type="color" className="ds-opt-color" value={optionBar.fill} onChange={e => setOptionBar({...optionBar, fill: e.target.value})} title="Fill" />
              <input type="color" className="ds-opt-color" value={optionBar.stroke} onChange={e => setOptionBar({...optionBar, stroke: e.target.value})} title="Stroke" />
              <input type="number" className="ds-opt-input" value={optionBar.strokeWidth} onChange={e => setOptionBar({...optionBar, strokeWidth: parseFloat(e.target.value)})} min="0" max="50" step="0.5" placeholder="Stroke" />
              <input type="number" className="ds-opt-input" value={optionBar.radius} onChange={e => setOptionBar({...optionBar, radius: parseFloat(e.target.value)})} min="0" max="100" placeholder="Radius" />
            </>
          )}
          {activeTool === 'move' && (
            <>
              <label className="ds-opt-check"><input type="checkbox" checked={optionBar.autoSelect} onChange={e => setOptionBar({...optionBar, autoSelect: e.target.checked})} /> Auto-Select</label>
              <label className="ds-opt-check"><input type="checkbox" checked={optionBar.showTransform} onChange={e => setOptionBar({...optionBar, showTransform: e.target.checked})} /> Show Transform</label>
              <select className="ds-opt-select" value={optionBar.align} onChange={e => setOptionBar({...optionBar, align: e.target.value})}>
                <option value="left">Align Left</option>
                <option value="center">Align Center</option>
                <option value="right">Align Right</option>
                <option value="top">Align Top</option>
                <option value="middle">Align Middle</option>
                <option value="bottom">Align Bottom</option>
              </select>
            </>
          )}
        </div>
        <div className="ds-option-quick-actions">
          <button className="ds-opt-btn" title="Export SVG (Ctrl+E)" onClick={exportSvg}>⬇ SVG</button>
          <button className="ds-opt-btn" title="Save (Ctrl+S)" onClick={handleSave}>💾 Save</button>
          <button className="ds-opt-btn" title="Close" onClick={onClose}>✕</button>
        </div>
      </div>

      <div className="ds-workspace-main">
        {/* Toolbox - Left */}
        <div className="ds-toolbox">
          {TOOLS.map(tool => (
            <button
              key={tool.id}
              type="button"
              className={`ds-tool-btn ${activeTool === tool.id ? 'active' : ''}`}
              onClick={() => handleToolSelect(tool.id)}
              title={`${tool.label} (${tool.shortcut})`}
              style={{ cursor: tool.cursor }}
            >
              <span>{tool.icon}</span>
            </button>
          ))}
          <div className="ds-toolbox-divider" />
          {/* Color chips */}
          <div className="ds-toolbox-colors">
            <div className="ds-color-chip-group">
              <input
                type="color"
                className="ds-color-chip-fill"
                value={colorFill}
                onChange={e => { setColorFill(e.target.value); setOptionBar({...optionBar, fill: e.target.value}); }}
                title="Fill Color"
              />
              <input
                type="color"
                className="ds-color-chip-stroke"
                value={colorStroke}
                onChange={e => { setColorStroke(e.target.value); setOptionBar({...optionBar, stroke: e.target.value}); }}
                title="Stroke Color"
              />
            </div>
            <button className="ds-tool-btn" title="Swap Colors (X)" onClick={() => { const t = colorFill; setColorFill(colorStroke); setColorStroke(t); }}>⇄</button>
            <button className="ds-tool-btn" title="Default Colors (D)" onClick={() => { setColorFill('#000000'); setColorStroke('#ffffff00'); }}>⬜</button>
          </div>
        </div>

        {/* Canvas Area - Center */}
        <div className="ds-canvas-area" ref={containerRef} onWheel={handleWheel} onMouseDown={handleMouseDown}>
          {showRulers && (
            <>
              <div className="ds-ruler ds-ruler-h">
                {[...Array(20)].map((_, i) => <span key={i} style={{ left: `${i * 5}%` }}>{i * 50}</span>)}
              </div>
              <div className="ds-ruler ds-ruler-v">
                {[...Array(20)].map((_, i) => <span key={i} style={{ top: `${i * 5}%` }}>{i * 50}</span>)}
              </div>
            </>
          )}
          <div
            className="ds-canvas"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
            }}
          >
            {showGrid && <div className="ds-grid-pattern" />}
            <div
              ref={svgRef}
              className="ds-design-preview"
              role="img"
              aria-label="Canvas workspace"
              dangerouslySetInnerHTML={{ __html: design?.svg || '' }}
            />
          </div>
        </div>

        {/* Panels - Right */}
        <div className="ds-panels">
          {panels.map(panel => (
            <div key={panel.id} className={`ds-panel ${panel.open ? 'open' : 'collapsed'}`}>
              <div className="ds-panel-header" onClick={() => togglePanel(panel.id)}>
                <span>{panel.icon}</span>
                <span>{panel.label}</span>
                <span className="ds-panel-toggle">{panel.open ? '▼' : '▶'}</span>
              </div>
              {panel.open && (
                <div className="ds-panel-content">
                  {panel.id === 'layers' && (
                    <div className="ds-layers-panel">
                      <div className="ds-layers-toolbar">
                        <button className="ds-mini-btn" title="New Layer" onClick={() => addNewLayer()}>+</button>
                        <button className="ds-mini-btn" title="New Group" onClick={() => addNewLayer('group')}>☰</button>
                        <button className="ds-mini-btn" title="Delete" onClick={() => selectedLayerIds.forEach(deleteLayer)} disabled={selectedLayerIds.length === 0}>🗑</button>
                      </div>
                      <div className="ds-layers-list">
                        {flatLayers.map(layer => (
                          <div
                            key={layer.id}
                            className={`ds-layer-row ${selectedLayerIds.includes(layer.id) ? 'selected' : ''} ${layer.locked ? 'locked' : ''} ${!layer.visible ? 'hidden' : ''}`}
                            style={{ paddingLeft: `${12 + layer.depth * 16}px` }}
                            onClick={() => {
                              if (e.shiftKey) {
                                setSelectedLayerIds(prev => [...prev, layer.id]);
                              } else if (e.ctrlKey || e.metaKey) {
                                setSelectedLayerIds(prev => prev.includes(layer.id) ? prev.filter(id => id !== layer.id) : [...prev, layer.id]);
                              } else {
                                setSelectedLayerIds([layer.id]);
                              }
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              // Context menu for layer
                            }}
                          >
                            <button
                              className="ds-layer-visibility"
                              onClick={(e) => { e.stopPropagation(); toggleLayerVisibility(layer.id); }}
                              title={layer.visible ? 'Hide' : 'Show'}
                            >
                              {layer.visible ? '👁' : '🚫'}
                            </button>
                            <button
                              className="ds-layer-lock"
                              onClick={(e) => { e.stopPropagation(); toggleLayerLock(layer.id); }}
                              title={layer.locked ? 'Unlock' : 'Lock'}
                            >
                              {layer.locked ? '🔒' : '🔓'}
                            </button>
                            <span className="ds-layer-icon">{getLayerIcon(layer.type)}</span>
                            <span className="ds-layer-name" title={layer.name}>{layer.name}</span>
                            <span className="ds-layer-opacity">{Math.round(layer.opacity * 100)}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  
                  {panel.id === 'properties' && selectedLayer && (
                    <div className="ds-properties-panel">
                      <h4>{selectedLayer.name}</h4>
                      <div className="ds-prop-row">
                        <label>Opacity</label>
                        <input type="range" min="0" max="100" value={selectedLayer.opacity * 100} onChange={e => updateLayerInSvg(selectedLayer.id, { opacity: parseFloat(e.target.value) / 100 })} />
                        <span>{Math.round(selectedLayer.opacity * 100)}%</span>
                      </div>
                      {(selectedLayer.type === 'text' || selectedLayer.tagName === 'text') && (
                        <>
                          <div className="ds-prop-row">
                            <label>Font Family</label>
                            <select value={selectedLayer.fontFamily} onChange={e => updateLayerInSvg(selectedLayer.id, { fontFamily: e.target.value })}>
                              {FONT_OPTIONS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                            </select>
                          </div>
                          <div className="ds-prop-row">
                            <label>Font Size</label>
                            <input type="number" value={parseInt(selectedLayer.fontSize) || 16} onChange={e => updateLayerInSvg(selectedLayer.id, { fontSize: `${e.target.value}px` })} min="6" max="200" />
                          </div>
                          <div className="ds-prop-row">
                            <label>Font Weight</label>
                            <select value={selectedLayer.fontWeight} onChange={e => updateLayerInSvg(selectedLayer.id, { fontWeight: e.target.value })}>
                              <option value="normal">Normal</option>
                              <option value="bold">Bold</option>
                              <option value="100">Thin</option>
                              <option value="300">Light</option>
                              <option value="500">Medium</option>
                              <option value="600">Semi-bold</option>
                              <option value="700">Bold</option>
                              <option value="900">Black</option>
                            </select>
                          </div>
                          <div className="ds-prop-row">
                            <label>Text Color</label>
                            <input type="color" value={selectedLayer.fill} onChange={e => updateLayerInSvg(selectedLayer.id, { fill: e.target.value })} />
                          </div>
                          <div className="ds-prop-row">
                            <label>Text Content</label>
                            <textarea value={selectedLayer.textContent} onChange={e => updateLayerInSvg(selectedLayer.id, { textContent: e.target.value })} rows={3} />
                          </div>
                        </>
                      )}
                      {(selectedLayer.type === 'shape' || selectedLayer.type === 'path') && (
                        <>
                          <div className="ds-prop-row">
                            <label>Fill</label>
                            <input type="color" value={selectedLayer.fill} onChange={e => updateLayerInSvg(selectedLayer.id, { fill: e.target.value })} />
                          </div>
                          <div className="ds-prop-row">
                            <label>Stroke</label>
                            <input type="color" value={selectedLayer.stroke} onChange={e => updateLayerInSvg(selectedLayer.id, { stroke: e.target.value })} />
                          </div>
                          <div className="ds-prop-row">
                            <label>Stroke Width</label>
                            <input type="number" value={parseFloat(selectedLayer.strokeWidth) || 1} onChange={e => updateLayerInSvg(selectedLayer.id, { strokeWidth: e.target.value })} min="0" max="50" step="0.5" />
                          </div>
                        </>
                      )}
                      <div className="ds-prop-row">
                        <label>Transform</label>
                        <input type="text" value={selectedLayer.transform} onChange={e => updateLayerInSvg(selectedLayer.id, { transform: e.target.value })} placeholder="translate(x,y) rotate(deg) scale(x,y)" />
                      </div>
                    </div>
                  )}
                  
                  {panel.id === 'color' && (
                    <div className="ds-color-panel">
                      <div className="ds-color-picker-large">
                        <input type="color" value={colorFill} onChange={e => setColorFill(e.target.value)} style={{ width: '100%', height: '120px', border: 'none', borderRadius: '4px', cursor: 'crosshair' }} />
                      </div>
                      <div className="ds-color-chips">
                        <label>Fill: <input type="color" value={colorFill} onChange={e => { setColorFill(e.target.value); setOptionBar({...optionBar, fill: e.target.value}); }} /></label>
                        <label>Stroke: <input type="color" value={colorStroke} onChange={e => { setColorStroke(e.target.value); setOptionBar({...optionBar, stroke: e.target.value}); }} /></label>
                      </div>
                      <div className="ds-color-modes">
                        <button className="ds-mini-btn">RGB</button>
                        <button className="ds-mini-btn">HSB</button>
                        <button className="ds-mini-btn">CMYK</button>
                        <button className="ds-mini-btn">HEX</button>
                      </div>
                    </div>
                  )}
                  
                  {panel.id === 'swatches' && (
                    <div className="ds-swatches-panel">
                      <div className="ds-swatches-grid">
                        {['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#ffa500', '#800080', '#008000', '#ffc0cb', '#a52a2a', '#808080', '#c0c0c0', '#404040'].map(c => (
                          <button key={c} className="ds-swatch" style={{ background: c }} onClick={() => { setColorFill(c); setOptionBar({...optionBar, fill: c}); }} title={c} />
                        ))}
                      </div>
                    </div>
                  )}
                  
                  {panel.id === 'styles' && (
                    <div className="ds-styles-panel">
                      <p className="ds-muted">Layer styles coming soon...</p>
                    </div>
                  )}
                  
                  {panel.id === 'history' && (
                    <div className="ds-history-panel">
                      <div className="ds-history-list">
                        {history.map((h, i) => (
                          <div key={i} className={`ds-history-item ${i === historyIndex ? 'current' : ''}`} onClick={() => setHistoryIndex(i)}>
                            {i === 0 ? '📄 Open' : `↩ Step ${i}`}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  
                  {panel.id === 'libraries' && (
                    <div className="ds-libraries-panel">
                      <p className="ds-muted">Libraries panel - connect to cloud assets</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Status Bar */}
      <div className="ds-status-bar">
        <div className="ds-status-left">
          <span>Layer: {selectedLayer?.name || 'None'}</span>
          <span>|</span>
          <span>{selectedLayer?.type || ''}</span>
          <span>|</span>
          <span>Zoom: {Math.round(zoom * 100)}%</span>
        </div>
        <div className="ds-status-center">
          <span>Document: {design?.title || 'Untitled'}</span>
          <span>|</span>
          <span>{activeTool}</span>
        </div>
        <div className="ds-status-right">
          <button className="ds-status-btn" onClick={() => setZoom(1)} title="100%">100%</button>
          <button className="ds-status-btn" onClick={() => setShowGrid(!showGrid)} title="Toggle Grid">{showGrid ? '☑' : '☐'} Grid</button>
          <button className="ds-status-btn" onClick={() => setShowRulers(!showRulers)} title="Toggle Rulers">{showRulers ? '☑' : '☐'} Rulers</button>
        </div>
      </div>
    </div>
  );
};

const getLayerIcon = (type) => {
  const icons = {
    text: 'T',
    path: '✎',
    shape: '○',
    line: '━',
    group: '☰',
    image: '🖼',
    gradient: '⬡',
    'gradient-stop': '◆',
    defs: '⚙',
    element: '□',
  };
  return icons[type] || '□';
};

const DesignCard = ({ design, onEdit, onDownload }) => {
  if (!design || (!design.svg && !design.colors?.length && !design.notes?.length)) return null;
  const cleaned = sanitizeSvg(design.svg);
  return (
    <div className="ds-design">
      {cleaned && (
        <div
          className="ds-design-preview"
          role="img"
          aria-label={design.title || 'Hasil desain AI'}
          dangerouslySetInnerHTML={{ __html: cleaned }}
        />
      )}
      {(design.title || design.category) && (
        <div className="ds-design-head">
          <strong>{design.title || 'Desain AI'}</strong>
          {design.category && <span className="ds-tag">{design.category}</span>}
          {design.dimensions && <span className="ds-tag ds-tag-dim">{design.dimensions}</span>}
        </div>
      )}
      {design.colors?.length > 0 && (
        <div className="ds-colors" aria-label="Palet warna">
          {design.colors.map((c, i) => (
            <button
              type="button"
              key={i}
              className="ds-swatch"
              style={{ background: c }}
              title={`${c} — klik untuk salin`}
              onClick={() => navigator.clipboard?.writeText(c)}
            />
          ))}
        </div>
      )}
      {design.fonts?.length > 0 && (
        <div className="ds-fonts">
          {design.fonts.map((f, i) => <span key={i} className="ds-tag">{f}</span>)}
        </div>
      )}
      {design.notes?.length > 0 && (
        <ul className="ds-notes">
          {design.notes.map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      )}
      <div className="ds-design-actions">
        {cleaned && (
          <button
            type="button"
            className="ds-btn ds-btn-ghost"
            onClick={onDownload}
          >
            ⬇ Unduh SVG
          </button>
        )}
        {cleaned && (
          <button
            type="button"
            className="ds-btn ds-btn-primary"
            onClick={() => onEdit(design, cleaned)}
          >
            ✏️ Edit di Workspace
          </button>
        )}
      </div>
    </div>
  );
};

const DesignStudio = () => {
  const [kind, setKind] = useState('logo');
  const [brief, setBrief] = useState('');
  const [style, setStyle] = useState('');
  const [dimensions, setDimensions] = useState('');
  const [messages, setMessages] = useState([]);
  const [sessionId, setSessionId] = useState(() => {
    try { return window.localStorage.getItem(SESSION_KEY) || ''; } catch { return ''; }
  });
  const [title, setTitle] = useState('Desain baru');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [showLibrary, setShowLibrary] = useState(false);
  const threadRef = useRef(null);
  const textareaRef = useRef(null);

  // Reference images state
  const [referenceImages, setReferenceImages] = useState([]);
  const fileInputRef = useRef(null);

  // Editor state
  const [editingDesign, setEditingDesign] = useState(null);
  const [editingOriginalSvg, setEditingOriginalSvg] = useState('');

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (!busy && brief.trim()) generate();
    }
  };

  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [messages, busy]);

  useEffect(() => {
    if (!sessionId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/api/ai/design/sessions/${sessionId}`, { credentials: 'include' });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (cancelled) return;
        setTitle(data.title || 'Desain baru');
        if (data.messages?.length) setMessages(data.messages);
      } catch {
        try { window.localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
        setSessionId('');
      }
    })();
    return () => { cancelled = true; };
  }, [sessionId]);

  const adoptSession = (id) => {
    try { window.localStorage.setItem(SESSION_KEY, id); } catch { /* ignore */ }
    setSessionId(id);
  };

  const loadLibrary = async () => {
    try {
      const res = await fetch(`${API_URL}/api/ai/design/sessions`, { credentials: 'include' });
      setSessions(res.ok ? await res.json() : []);
    } catch {
      setSessions([]);
    }
    setShowLibrary((v) => !v);
  };

  const newSession = () => {
    try { window.localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
    setSessionId('');
    setMessages([]);
    setBrief('');
    setTitle('Desain baru');
    setStatus('');
    setEditingDesign(null);
  };

  const openSession = async (id) => {
    setShowLibrary(false);
    if (id === sessionId) return;
    setMessages([]);
    adoptSession(id);
  };

  const deleteSession = async (id) => {
    try {
      await fetch(`${API_URL}/api/ai/design/sessions/${id}`, { method: 'DELETE', credentials: 'include' });
      setSessions((prev) => prev.filter((s) => s.session_id !== id));
      if (id === sessionId) newSession();
    } catch {
      setStatus('Gagal menghapus sesi desain.');
    }
  };

  // File upload handlers
  const handleFileUpload = (files) => {
    const validFiles = Array.from(files).filter(f => 
      f.type.startsWith('image/') || f.type === 'application/pdf'
    );
    
    validFiles.forEach(file => {
      const reader = new FileReader();
      reader.onload = (e) => {
        setReferenceImages(prev => [...prev, {
          id: `ref-${Date.now()}-${Math.random()}`,
          name: file.name,
          type: file.type,
          size: file.size,
          dataUrl: e.target.result,
          preview: file.type.startsWith('image/') ? e.target.result : null,
        }]);
      };
      reader.readAsDataURL(file);
    });
  };

  const removeReferenceImage = (id) => {
    setReferenceImages(prev => prev.filter(img => img.id !== id));
  };

  const clearReferenceImages = () => {
    setReferenceImages([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.files.length > 0) {
      handleFileUpload(e.dataTransfer.files);
    }
  };

  const generate = async (overrideBrief, overrideKind) => {
    const text = (overrideBrief ?? brief).trim();
    if (!text) {
      setStatus('Tulis brief desain terlebih dahulu.');
      return;
    }
    setStatus('');
    setBusy(true);
    const history = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const res = await fetch(`${API_URL}/api/ai/design/assist`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brief: text,
          kind: overrideKind ?? kind,
          style,
          dimensions,
          history,
          session_id: sessionId || undefined,
          referenceImages: referenceImages.map(img => ({
            name: img.name,
            type: img.type,
            dataUrl: img.dataUrl,
          })),
        }),
      });
      const raw = await res.text();
      let data = {};
      try { data = raw ? JSON.parse(raw) : {}; } catch { data = { detail: raw }; }
      if (!res.ok) throw new Error(data.detail || 'Asisten desain gagal merespons.');
      if (!sessionId && data.session_id) adoptSession(data.session_id);
      if (data.title) setTitle(data.title);
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: text, kind: overrideKind ?? kind },
        {
          role: 'assistant',
          content: data.reply || '(Tidak ada balasan)',
          design: data.design || {},
          alternatives: data.alternatives || [],
        },
      ]);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  };

  const useAlternative = (alt) => {
    setBrief(alt);
    setStatus('Alternatif dimuat ke kotak brief. Sesuaikan seperlunya lalu Generate.');
  };

  const handleEditDesign = (design, originalSvg) => {
    setEditingDesign(design);
    setEditingOriginalSvg(originalSvg);
  };

  const handleSaveDesign = (updatedDesign) => {
    setMessages(prev => prev.map(m => {
      if (m.design && m.design.title === editingDesign?.title) {
        return { ...m, design: updatedDesign };
      }
      return m;
    }));
    setEditingDesign(null);
    setStatus('Desain diperbarui dan disimpan ke riwayat.');
  };

  const handleCloseEditor = () => {
    setEditingDesign(null);
  };

  return (
    <section className="design-studio" aria-label="Asisten Desain Digital">
      <header className="ds-head">
        <div>
          <p className="ds-eyebrow">DESIGN AI · SKILL: DIGITAL STUDIO</p>
          <h2>Asisten Desain Digital</h2>
          <p className="ds-sub">
            Buat logo, poster, banner, konten sosial media, identitas merek, elemen UI,
            dan mockup langsung dari brief — lengkap dengan palet, font, dan SVG siap pakai.
            <br />
            <strong>Workspace Editor (Photoshop-like):</strong> klik "Edit di Workspace" pada hasil desain untuk membuka editor lengkap dengan Menu Bar, Option Bar, Toolbox, Panel Palettes (Layers, Properties, Color, Swatches, History), Canvas, dan Status Bar.
          </p>
        </div>
        <div className="ds-head-actions">
          <button type="button" className="ds-btn ds-btn-ghost" onClick={loadLibrary}>
            {showLibrary ? 'Tutup riwayat' : 'Riwayat desain'}
          </button>
          <button type="button" className="ds-btn ds-btn-ghost" onClick={newSession}>+ Desain baru</button>
        </div>
      </header>

      {showLibrary && (
        <div className="ds-library">
          {sessions.length === 0 && <p className="ds-muted">Belum ada desain tersimpan.</p>}
          {sessions.map((item) => (
            <div className="ds-library-item" key={item.session_id}>
              <button type="button" onClick={() => openSession(item.session_id)}>
                <strong>{item.title}</strong>
                <span>{item.preview || 'Kosong'}</span>
              </button>
              <button type="button" className="ds-library-del" onClick={() => deleteSession(item.session_id)} aria-label="Hapus desain">
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {editingDesign ? (
        /* Editor Workspace Mode */
        <div className="ds-editor-fullscreen">
          <DesignWorkspace
            design={editingDesign}
            originalSvg={editingOriginalSvg}
            onSave={handleSaveDesign}
            onClose={handleCloseEditor}
          />
        </div>
      ) : (
        /* Normal Mode */
        <div className="ds-grid">
          {/* Panel brief */}
          <div className="ds-panel ds-brief-panel">
            <div className="ds-panel-head">
              <input
                className="ds-title-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                aria-label="Judul desain"
              />
            </div>

            <div className="ds-kind-bar" role="group" aria-label="Jenis desain">
              {KINDS.map((k) => (
                <button
                  type="button"
                  key={k.id}
                  className={`ds-kind-btn ${kind === k.id ? 'is-active' : ''}`}
                  onClick={() => setKind(k.id)}
                  aria-pressed={kind === k.id}
                  title={`Jenis: ${k.label}`}
                >
                  <span aria-hidden="true">{k.icon}</span>{k.label}
                </button>
              ))}
            </div>

            {/* Reference Images Upload */}
            <div className="ds-upload-section">
              <input
                type="file"
                ref={fileInputRef}
                id="design-file-upload"
                className="ds-file-input"
                accept="image/*,.pdf"
                multiple
                onChange={(e) => handleFileUpload(e.target.files)}
                style={{ display: 'none' }}
              />
              <div
                className={`ds-drop-zone ${referenceImages.length > 0 ? 'has-files' : ''}`}
                onClick={triggerFileInput}
                onDragOver={handleDragOver}
                onDrop={handleDrop}
              >
                <input
                  type="file"
                  accept="image/*,.pdf"
                  multiple
                  onChange={(e) => handleFileUpload(e.target.files)}
                  style={{ display: 'none' }}
                />
                <div className="ds-drop-content">
                  <span className="ds-drop-icon">📎</span>
                  <p className="ds-drop-text">
                    {referenceImages.length === 0 
                      ? 'Klik atau tarik gambar referensi di sini (PNG, JPG, SVG, PDF)' 
                      : `${referenceImages.length} file referensi ditambahkan`}
                  </p>
                  <span className="ds-drop-hint">Maks 5 file · 10MB/file</span>
                </div>
                {referenceImages.length > 0 && (
                  <button
                    type="button"
                    className="ds-clear-refs"
                    onClick={(e) => { e.stopPropagation(); clearReferenceImages(); }}
                    title="Hapus semua referensi"
                  >
                    ✕ Hapus
                  </button>
                )}
              </div>
              {referenceImages.length > 0 && (
                <div className="ds-ref-previews">
                  {referenceImages.map(img => (
                    <div key={img.id} className="ds-ref-item">
                      {img.preview ? (
                        <img src={img.preview} alt={img.name} className="ds-ref-thumb" />
                      ) : (
                        <div className="ds-ref-thumb pdf-icon">📄</div>
                      )}
                      <div className="ds-ref-info">
                        <span className="ds-ref-name" title={img.name}>{img.name}</span>
                        <span className="ds-ref-size">{(img.size / 1024).toFixed(1)} KB</span>
                      </div>
                      <button
                        type="button"
                        className="ds-ref-remove"
                        onClick={(e) => { e.stopPropagation(); removeReferenceImage(img.id); }}
                        aria-label={`Hapus ${img.name}`}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <textarea
              ref={textareaRef}
              className="ds-textarea"
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Tulis brief desain di sini. Contoh: logo untuk kedai kopi bernama Seduh, gaya flat modern, palet hangat, harus terlihat bagus di cangkir dan kemasan…"
              spellCheck="false"
            />

            <div className="ds-meta-row">
              <label>
                <span>Gaya</span>
                <input
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  placeholder="mis. flat, minimalis, retro"
                />
              </label>
              <label>
                <span>Dimensi</span>
                <input
                  value={dimensions}
                  onChange={(e) => setDimensions(e.target.value)}
                  placeholder="mis. 1080x1080"
                />
              </label>
            </div>

            <div className="ds-quick">
              {QUICK_BRIEFS.map((q, i) => (
                <button
                  type="button"
                  key={i}
                  className="ds-quick-btn"
                  disabled={busy}
                  onClick={() => { setBrief(q.brief); setKind(q.kind); }}
                  title="Muat brief contoh ke kotak brief"
                >
                  {q.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="ds-btn ds-btn-primary ds-generate"
              disabled={busy || !brief.trim()}
              onClick={() => generate()}
            >
              {busy ? 'Membuat desain…' : <>
                <span style={{fontSize: '1.4em', lineHeight: 1, display: 'inline-block', transform: 'translateY(2px)', marginRight: '6px'}}>🌷</span>
                Generate desain
              </>}
            </button>
          </div>

          {/* Panel hasil */}
          <div className="ds-panel ds-thread-panel">
            <div className="ds-thread" ref={threadRef}>
              {messages.length === 0 && !busy && (
                <div className="ds-empty">
                  <p className="ds-muted">Belum ada desain. Pilih jenis desain, tulis brief, lalu klik Generate.</p>
                </div>
              )}
              {messages.map((m, idx) => (
                <article key={idx} className={`ds-msg ${m.role === 'user' ? 'ds-msg-user' : 'ds-msg-ai'}`}>
                  <span className="ds-msg-role">{m.role === 'user' ? 'Brief Anda' : 'Design AI'}</span>
                  <div className="ds-msg-body">{m.content}</div>
                  {m.design && (
                    <DesignCard
                      design={m.design}
                      onEdit={handleEditDesign}
                      onDownload={() => {
                        const cleaned = sanitizeSvg(m.design.svg);
                        const blob = new Blob([cleaned], { type: 'image/svg+xml' });
                        const url = URL.createObjectURL(blob);
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = `${(m.design.title || 'desain-ai').replace(/[^\w-]+/g, '-').toLowerCase()}.svg`;
                        link.click();
                        URL.revokeObjectURL(url);
                      }}
                    />
                  )}
                  {m.alternatives?.length > 0 && (
                    <div className="ds-alts">
                      {m.alternatives.map((alt, i) => (
                        <button
                          type="button"
                          key={i}
                          className="ds-alt"
                          onClick={() => useAlternative(alt)}
                        >
                          <span>Alternatif {i + 1}</span>
                          {alt}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              ))}
              {busy && (
                <article className="ds-msg ds-msg-ai">
                  <span className="ds-msg-role">Design AI</span>
                  <div className="ds-typing"><i /><i /><i /></div>
                </article>
              )}
            </div>
            {status && <p className="ds-status" role="status">{status}</p>}
            <p className="ds-hint">Hasil SVG bisa diunduh dan dipakai langsung. Semua desain tersimpan otomatis ke riwayat. ⌘/Ctrl + Enter untuk generate.</p>
          </div>
        </div>
      )}
    </section>
  );
};

export default DesignStudio;