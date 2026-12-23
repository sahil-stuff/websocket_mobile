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
      let allStrokes = [];
      let tictactoeTimeout = null;
      let winCooldownTimeout = null;
      let announcedWin = false;
      let lastWinKey = null;

      function getStrokeBounds(pts) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
        return { minX, minY, maxX, maxY };
      }

      function removeErasedStrokes(eraserPts) {
        if (!eraserPts || eraserPts.length === 0) return;
        const eb = getStrokeBounds(eraserPts);
        const pad = 18;
        allStrokes = allStrokes.filter(s => {
          const sb = getStrokeBounds(s);
          const overlaps = !(
            sb.maxX < eb.minX - pad ||
            sb.minX > eb.maxX + pad ||
            sb.maxY < eb.minY - pad ||
            sb.minY > eb.maxY + pad
          );
          return !overlaps;
        });
      }

      canvas.on('path:created', function(opt) {
        if (opt.path) {
          if (!opt.path.id) {
            opt.path.id = 'path_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
          }
          sendToNative({
            type: 'FABRIC_EVENT',
            event: 'draw',
            data: opt.path.toJSON(['id'])
          });

          if (opt.path.path) {
            let pts = opt.path.path.map(p => ({ x: p[1] || 0, y: p[2] || 0 }));
            if (currentTool === 'eraser' || opt.path.stroke === '#ffffff') {
              removeErasedStrokes(pts);
            } else {
              pts.id = opt.path.id;
              pts.color = opt.path.stroke;
              allStrokes.push(pts);
              clearTimeout(tictactoeTimeout);
              tictactoeTimeout = setTimeout(analyzeStrokes, 500);
            }
          }
        }
      });

      canvas.on('object:removed', function(opt) {
        if (opt.target && opt.target.id) {
          allStrokes = allStrokes.filter(s => s.id !== opt.target.id);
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

      // --- TIC TAC TOE PATTERN & WIN RECOGNITION ALGORITHM ---
      
      function distance(p1, p2) { return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2)); }
      
      function analyzeStrokes() {
        if (announcedWin || allStrokes.length < 3) return;
        
        let candidateItems = [];

        // 1. Calculate bounding box & properties for each stroke
        for (let i = 0; i < allStrokes.length; i++) {
          let s = allStrokes[i];
          if (!s || s.length < 3) continue;
          let minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity;
          for(let p of s) {
             if(p.x < minX) minX=p.x; if(p.y < minY) minY=p.y;
             if(p.x > maxX) maxX=p.x; if(p.y > maxY) maxY=p.y;
          }
          let w = maxX - minX, h = maxY - minY;
          let cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
          let dist = distance(s[0], s[s.length - 1]);
          let isClosed = dist < Math.max(40, Math.max(w, h) * 0.4);

          candidateItems.push({
            id: i,
            stroke: s,
            cx, cy, minX, minY, maxX, maxY, w, h,
            isClosed,
            color: s.color || '#000000'
          });
        }

        if (candidateItems.length < 3) return;

        // 2. Identify 'O' vs 'X' strokes
        let rawO = [];
        let rawLines = [];

        for (let item of candidateItems) {
          // Grid lines usually span over 35% of canvas width or height
          let isGridLine = item.w > window.innerWidth * 0.35 || item.h > window.innerHeight * 0.35;
          if (isGridLine) continue;

          if (item.isClosed && item.w > 15 && item.h > 15) {
            rawO.push(item);
          } else if (item.w > 10 && item.h > 10) {
            rawLines.push(item);
          }
        }

        // Merge intersecting diagonal strokes into single 'X' symbols
        let symbols = [];
        let usedLineIndices = new Set();

        for (let i = 0; i < rawLines.length; i++) {
          if (usedLineIndices.has(i)) continue;
          let lineA = rawLines[i];
          let matchedPair = false;

          for (let j = i + 1; j < rawLines.length; j++) {
            if (usedLineIndices.has(j)) continue;
            let lineB = rawLines[j];
            let centerDist = distance({ x: lineA.cx, y: lineA.cy }, { x: lineB.cx, y: lineB.cy });

            if (centerDist < 60) {
              symbols.push({
                type: 'X',
                cx: (lineA.cx + lineB.cx) / 2,
                cy: (lineA.cy + lineB.cy) / 2,
                color: lineA.color
              });
              usedLineIndices.add(i);
              usedLineIndices.add(j);
              matchedPair = true;
              break;
            }
          }

          if (!matchedPair && lineA.w > 20 && lineA.h > 20) {
            symbols.push({
              type: 'X',
              cx: lineA.cx,
              cy: lineA.cy,
              color: lineA.color
            });
            usedLineIndices.add(i);
          }
        }

        for (let oItem of rawO) {
          symbols.push({
            type: 'O',
            cx: oItem.cx,
            cy: oItem.cy,
            color: oItem.color
          });
        }

        if (symbols.length < 3) return;

        // 3. Group symbols into relative 3x3 grid cells
        let minX = Math.min(...symbols.map(s => s.cx));
        let maxX = Math.max(...symbols.map(s => s.cx));
        let minY = Math.min(...symbols.map(s => s.cy));
        let maxY = Math.max(...symbols.map(s => s.cy));

        let spanX = Math.max(maxX - minX, 120);
        let spanY = Math.max(maxY - minY, 120);

        let grid = [
          [null, null, null],
          [null, null, null],
          [null, null, null]
        ];

        for (let sym of symbols) {
          let col = Math.min(2, Math.floor(((sym.cx - minX) / spanX) * 3));
          let row = Math.min(2, Math.floor(((sym.cy - minY) / spanY) * 3));
          grid[row][col] = sym;
        }

        // 4. Check all 8 winning patterns (3 Rows, 3 Columns, 2 Diagonals)
        let linesToCheck = [
          // Rows
          [[0,0], [0,1], [0,2]],
          [[1,0], [1,1], [1,2]],
          [[2,0], [2,1], [2,2]],
          // Columns
          [[0,0], [1,0], [2,0]],
          [[0,1], [1,1], [2,1]],
          [[0,2], [1,2], [2,2]],
          // Diagonals
          [[0,0], [1,1], [2,2]],
          [[0,2], [1,1], [2,0]],
        ];

        for (let line of linesToCheck) {
          let s1 = grid[line[0][0]][line[0][1]];
          let s2 = grid[line[1][0]][line[1][1]];
          let s3 = grid[line[2][0]][line[2][1]];

          if (s1 && s2 && s3 && s1.type === s2.type && s2.type === s3.type) {
            const winKey = s1.type + ':' + line.map(c => c[0] + ',' + c[1]).join('|');
            if (winKey === lastWinKey) continue;
            lastWinKey = winKey;
            announcedWin = true;
            clearTimeout(winCooldownTimeout);
            winCooldownTimeout = setTimeout(() => {
              announcedWin = false;
            }, 5000);
            
            // Draw visual winning strikethrough line over the winning 3 symbols
            let strikeLine = new fabric.Line([s1.cx, s1.cy, s3.cx, s3.cy], {
              stroke: '#ef4444',
              strokeWidth: 6,
              strokeCap: 'round',
              selectable: false,
              evented: false,
              excludeFromExport: true
            });
            canvas.add(strikeLine);
            canvas.requestRenderAll();

            sendToNative({
              type: 'TICTACTOE_WIN',
              winner: s1.type === 'X' ? 'Player X' : 'Player O',
              winType: s1.type + ' (3-in-a-row)'
            });
            return;
          }
        }
      }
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
            canvas.freeDrawingBrush.width = data.brushWidth || 3;
          } else if (currentTool === 'eraser') {
            canvas.isDrawingMode = true;
            canvas.freeDrawingBrush.color = '#ffffff';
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
          canvas.requestRenderAll();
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
          canvas.requestRenderAll();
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
            canvas.requestRenderAll();
          });
        }
        else if (data.type === 'CLEAR' || data.type === 'REMOTE_CLEAR') {
          clearTimeout(tictactoeTimeout);
          clearTimeout(winCooldownTimeout);
          canvas.clear();
          canvas.backgroundColor = '#ffffff';
          canvas.requestRenderAll();
          allStrokes = [];
          announcedWin = false;
          lastWinKey = null;
        }
        else if (data.type === 'REMOTE_DRAW') {
          if (data.data) {
            fabric.util.enlivenObjects([data.data], function(objects) {
              objects.forEach(function(obj) {
                obj.set('excludeFromExport', true);
                canvas.add(obj);
                if (obj.type === 'path' && obj.path) {
                  let pts = obj.path.map(p => ({ x: p[1] || 0, y: p[2] || 0 }));
                  if (obj.stroke === '#ffffff') {
                    removeErasedStrokes(pts);
                  } else {
                    pts.id = obj.id;
                    pts.color = obj.stroke || '#000000';
                    allStrokes.push(pts);
                    clearTimeout(tictactoeTimeout);
                    tictactoeTimeout = setTimeout(analyzeStrokes, 500);
                  }
                }
              });
              canvas.requestRenderAll();
            });
          }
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
          if (obj) {
            canvas.remove(obj);
            allStrokes = allStrokes.filter(s => s.id !== data.objectId);
            canvas.renderAll();
          }
        }
        else if (data.type === 'SET_READ_ONLY') {
          const isReadOnly = !!data.isReadOnly;
          canvas.isDrawingMode = !isReadOnly;
          canvas.selection = !isReadOnly;
          canvas.forEachObject(function(obj) {
            obj.selectable = !isReadOnly;
            obj.evented = !isReadOnly;
          });
          canvas.renderAll();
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
