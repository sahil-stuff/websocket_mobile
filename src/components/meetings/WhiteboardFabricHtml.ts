export const getFabricWhiteboardHtml = () => `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <!-- Load Fabric.js -->
  <script src="https://cdnjs.cloudflare.com/ajax/libs/fabric.js/5.3.1/fabric.min.js"></script>
  <style>
    body, html { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background-color: transparent; font-family: sans-serif; touch-action: none; }
    .canvas-container { width: 100% !important; height: 100% !important; }
    canvas { display: block; touch-action: none; }
  </style>
</head>
<body>
  <canvas id="board"></canvas>
  <script>
    let canvas;
    let currentColor = '#000000';
    let currentTool = 'pen'; // 'pen', 'eraser', 'text', 'select'
    
    // Initialize Fabric.js
    function initCanvas() {
      canvas = new fabric.Canvas('board', {
        isDrawingMode: true,
        width: window.innerWidth,
        height: window.innerHeight,
        backgroundColor: '#ffffff'
      });
      
      canvas.freeDrawingBrush.color = currentColor;
      canvas.freeDrawingBrush.width = 3;

      // Handle Resize
      window.addEventListener('resize', () => {
        canvas.setWidth(window.innerWidth);
        canvas.setHeight(window.innerHeight);
        canvas.renderAll();
      });

      // --- EVENTS TO REACT NATIVE ---
      
      canvas.on('path:created', function(opt) {
        if (opt.path) {
          opt.path.id = 'path_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
          sendToNative({
            type: 'FABRIC_EVENT',
            event: 'draw',
            data: opt.path.toJSON(['id'])
          });
        }
      });

      canvas.on('object:added', function(opt) {
        if (!opt.target || opt.target.type === 'path' || opt.target.excludeFromExport) return;
        if (!opt.target.id) {
          opt.target.id = 'obj_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
          sendToNative({
            type: 'FABRIC_EVENT',
            event: 'draw',
            data: opt.target.toJSON(['id'])
          });
        }
      });

      canvas.on('object:modified', function(opt) {
        if (opt.target && opt.target.id) {
          sendToNative({
            type: 'FABRIC_EVENT',
            event: 'modify',
            objectId: opt.target.id,
            changes: opt.target.toJSON(['id'])
          });
        }
      });

      // --- TIC TAC TOE MOBILE HEURISTIC (Preserved) ---
      let allStrokes = [];
      let tictactoeTimeout = null;
      let announcedWin = false;
      
      function distance(p1, p2) { return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2)); }
      
      function analyzeStrokes() {
        if (announcedWin || allStrokes.length < 3) return;
        let symbols = [];
        let usedStrokes = new Set();

        for (let i = 0; i < allStrokes.length; i++) {
          let s = allStrokes[i];
          if (!s || s.length < 10) continue;
          let dist = distance(s[0], s[s.length-1]);
          let minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity;
          for(let p of s) {
             if(p.x < minX) minX=p.x; if(p.y < minY) minY=p.y;
             if(p.x > maxX) maxX=p.x; if(p.y > maxY) maxY=p.y;
          }
          let w = maxX-minX, h = maxY-minY, cx = (minX+maxX)/2, cy = (minY+maxY)/2;
          
          if (dist < 50 && w > 20 && h > 20) {
            symbols.push({ type: 'O', cx, cy, color: s.color });
            usedStrokes.add(i);
          }
        }
        for (let i = 0; i < allStrokes.length; i++) {
          if (usedStrokes.has(i)) continue;
          let s = allStrokes[i];
          let minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity;
          for(let p of s) {
             if(p.x < minX) minX=p.x; if(p.y < minY) minY=p.y;
             if(p.x > maxX) maxX=p.x; if(p.y > maxY) maxY=p.y;
          }
          let w = maxX-minX, h = maxY-minY, cx = (minX+maxX)/2, cy = (minY+maxY)/2;
          if (w > 20 && h > 20) {
             symbols.push({ type: 'X', cx, cy, color: s.color });
             usedStrokes.add(i);
          }
        }
        
        for (let type of ['X', 'O']) {
          let typedSyms = symbols.filter(s => s.type === type);
          if (typedSyms.length < 3) continue;
          for (let i = 0; i < typedSyms.length; i++) {
            for (let j = i+1; j < typedSyms.length; j++) {
              for (let k = j+1; k < typedSyms.length; k++) {
                let arr = [typedSyms[i], typedSyms[j], typedSyms[k]].sort((a,b) => a.cx !== b.cx ? a.cx - b.cx : a.cy - b.cy);
                let area = Math.abs(arr[0].cx*(arr[1].cy - arr[2].cy) + arr[1].cx*(arr[2].cy - arr[0].cy) + arr[2].cx*(arr[0].cy - arr[1].cy));
                if (area < 5000) {
                  let d1 = distance(arr[0], arr[1]);
                  let d2 = distance(arr[1], arr[2]);
                  if (Math.abs(d1 - d2) < 150 && d1 > 20) {
                    announcedWin = true;
                    sendToNative({ type: 'TICTACTOE_WIN', winner: arr[0].color || (type === 'X' ? '#ef4444' : '#3b82f6'), winType: 'Mobile Heuristic (' + type + 's)' });
                    return;
                  }
                }
              }
            }
          }
        }
      }

      canvas.on('path:created', function(opt) {
        if(opt.path && opt.path.path) {
           let pts = opt.path.path.map(p => ({x: p[1]||0, y: p[2]||0}));
           pts.color = opt.path.stroke;
           allStrokes.push(pts);
           clearTimeout(tictactoeTimeout);
           tictactoeTimeout = setTimeout(analyzeStrokes, 1000);
        }
      });
    }

    // --- MESSAGING ---

    function sendToNative(msg) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify(msg));
      }
    }

    document.addEventListener('message', handleMessage);
    window.addEventListener('message', handleMessage);

    function handleMessage(event) {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'SET_TOOL') {
          currentTool = data.tool;
          currentColor = data.color || currentColor;
          
          if (currentTool === 'pen') {
            canvas.isDrawingMode = true;
            canvas.freeDrawingBrush.color = currentColor;
            canvas.freeDrawingBrush.width = 3;
          } else if (currentTool === 'eraser') {
            canvas.isDrawingMode = true;
            canvas.freeDrawingBrush.color = '#ffffff'; // White for erase
            canvas.freeDrawingBrush.width = 30;
          } else {
            canvas.isDrawingMode = false;
          }
        } 
        else if (data.type === 'ADD_TEXT') {
          canvas.isDrawingMode = false;
          const text = new fabric.IText('Double Tap to Edit', {
            left: canvas.width / 2 - 50,
            top: canvas.height / 2 - 20,
            fontFamily: 'sans-serif',
            fill: currentColor,
            fontSize: 24,
            id: 'obj_' + Date.now() + '_' + Math.floor(Math.random() * 1000)
          });
          canvas.add(text);
          canvas.setActiveObject(text);
        }
        else if (data.type === 'ADD_SHAPE') {
          canvas.isDrawingMode = false;
          const rect = new fabric.Rect({
            left: canvas.width / 2 - 50,
            top: canvas.height / 2 - 50,
            fill: 'transparent',
            stroke: currentColor,
            strokeWidth: 3,
            width: 100,
            height: 100,
            id: 'obj_' + Date.now() + '_' + Math.floor(Math.random() * 1000)
          });
          canvas.add(rect);
          canvas.setActiveObject(rect);
        }
        else if (data.type === 'ADD_IMAGE') {
          fabric.Image.fromURL(data.base64, function(img) {
            img.set({
              left: canvas.width / 2 - 100,
              top: canvas.height / 2 - 100,
              id: 'obj_' + Date.now() + '_' + Math.floor(Math.random() * 1000)
            });
            img.scaleToWidth(200);
            canvas.add(img);
            canvas.setActiveObject(img);
          });
        }
        else if (data.type === 'CLEAR') {
          canvas.clear();
          canvas.backgroundColor = '#ffffff';
          allStrokes = [];
        }
        else if (data.type === 'REMOTE_DRAW') {
          fabric.util.enlivObj(data.data, function(obj) {
             obj.set('excludeFromExport', true);
             canvas.add(obj);
          });
        }
        else if (data.type === 'REMOTE_MODIFY') {
          let obj = canvas.getObjects().find(o => o.id === data.objectId);
          if (obj && data.changes) {
            obj.set(data.changes);
            obj.setCoords();
            canvas.renderAll();
          }
        }
        else if (data.type === 'REMOTE_DELETE') {
          let obj = canvas.getObjects().find(o => o.id === data.objectId);
          if (obj) canvas.remove(obj);
        }
      } catch (e) {
        console.error('Error parsing message:', e);
      }
    }

    // Start
    initCanvas();
  </script>
</body>
</html>
`;
