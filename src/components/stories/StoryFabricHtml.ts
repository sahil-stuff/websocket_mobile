export const getStoryFabricHtml = () => `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <script src="https://cdnjs.cloudflare.com/ajax/libs/fabric.js/5.3.1/fabric.min.js"></script>
  <style>
    body, html { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background-color: transparent; font-family: sans-serif; touch-action: none; }
    canvas { display: block; touch-action: none; }
  </style>
</head>
<body>
  <canvas id="board"></canvas>
  <script>
    let canvas;
    let currentColor = '#ffffff';
    let currentTool = 'select'; // 'pen', 'text', 'select', 'shape', 'image'
    
    function initCanvas() {
      canvas = new fabric.Canvas('board', {
        isDrawingMode: false,
        width: window.innerWidth,
        height: window.innerHeight,
      });
      
      canvas.freeDrawingBrush.color = currentColor;
      canvas.freeDrawingBrush.width = 5;

      window.addEventListener('resize', () => {
        canvas.setWidth(window.innerWidth);
        canvas.setHeight(window.innerHeight);
        canvas.renderAll();
      });
    }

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
          if (data.color) currentColor = data.color;
          
          if (currentTool === 'pen') {
            canvas.isDrawingMode = true;
            canvas.freeDrawingBrush.color = currentColor;
          } else {
            canvas.isDrawingMode = false;
          }
        } 
        else if (data.type === 'SET_BACKGROUND') {
          fabric.Image.fromURL(data.base64, function(img) {
            // Scale image to cover canvas while maintaining aspect ratio
            const scale = Math.max(canvas.width / img.width, canvas.height / img.height);
            img.set({
              originX: 'center',
              originY: 'center',
              left: canvas.width / 2,
              top: canvas.height / 2,
              scaleX: scale,
              scaleY: scale
            });
            canvas.setBackgroundImage(img, canvas.renderAll.bind(canvas));
          });
        }
        else if (data.type === 'ADD_TEXT') {
          canvas.isDrawingMode = false;
          const text = new fabric.IText('Type here...', {
            left: canvas.width / 2 - 60,
            top: canvas.height / 2 - 20,
            fontFamily: 'sans-serif',
            fill: currentColor,
            fontSize: 32,
            fontWeight: 'bold',
            shadow: new fabric.Shadow({
              color: 'rgba(0,0,0,0.5)',
              blur: 5,
              offsetX: 2,
              offsetY: 2
            })
          });
          canvas.add(text);
          canvas.setActiveObject(text);
        }
        else if (data.type === 'ADD_STICKER') {
          canvas.isDrawingMode = false;
          fabric.Image.fromURL(data.url, function(img) {
            img.set({
              left: canvas.width / 2 - 50,
              top: canvas.height / 2 - 50,
            });
            img.scaleToWidth(100);
            canvas.add(img);
            canvas.setActiveObject(img);
          });
        }
        else if (data.type === 'EXPORT_CANVAS') {
          // Export canvas to base64 PNG (transparent background)
          const base64 = canvas.toDataURL({
            format: 'png',
            multiplier: 1
          });
          sendToNative({ type: 'EXPORT_RESULT', base64 });
        }
        else if (data.type === 'CLEAR') {
          canvas.clear();
        }
      } catch (e) {
        console.error('Error parsing message:', e);
      }
    }

    initCanvas();
  </script>
</body>
</html>
`;
