import React, { useRef } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { WebView } from 'react-native-webview';
import { SOCKET_SERVER_URL } from '../../core/api/endpoints';

export default function Whiteboard({ meetingId }: { meetingId: string }) {
  const webviewRef = useRef<WebView>(null);

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
      <style>
        body, html { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background-color: #ffffff; }
        canvas { display: block; width: 100%; height: 100%; }
        .controls { position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%); display: flex; gap: 10px; }
        button { padding: 10px 20px; border-radius: 8px; border: none; background: #3b82f6; color: white; font-weight: bold; }
      </style>
      <script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>
    </head>
    <body>
      <canvas id="board"></canvas>
      <div class="controls">
        <button onclick="clearBoard()">Clear</button>
      </div>
      <script>
        const canvas = document.getElementById('board');
        const ctx = canvas.getContext('2d');
        let drawing = false;
        let current = {};
        
        const socket = io('${SOCKET_SERVER_URL}');
        socket.emit('meeting:join', { meetingId: '${meetingId}', displayName: 'Whiteboard User' });

        function resize() {
          canvas.width = window.innerWidth;
          canvas.height = window.innerHeight;
        }
        window.addEventListener('resize', resize);
        resize();

        function drawLine(x0, y0, x1, y1, emit) {
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.closePath();

          if (!emit) return;
          socket.emit('whiteboard:draw', {
            meetingId: '${meetingId}',
            x0: x0 / canvas.width,
            y0: y0 / canvas.height,
            x1: x1 / canvas.width,
            y1: y1 / canvas.height
          });
        }

        socket.on('whiteboard:draw', (data) => {
          drawLine(data.x0 * canvas.width, data.y0 * canvas.height, data.x1 * canvas.width, data.y1 * canvas.height, false);
        });

        socket.on('whiteboard:clear', () => {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        });

        window.clearBoard = function() {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          socket.emit('whiteboard:clear', { meetingId: '${meetingId}' });
        };

        canvas.addEventListener('touchstart', (e) => {
          drawing = true;
          current.x = e.touches[0].clientX;
          current.y = e.touches[0].clientY;
        });

        canvas.addEventListener('touchmove', (e) => {
          if (!drawing) return;
          drawLine(current.x, current.y, e.touches[0].clientX, e.touches[0].clientY, true);
          current.x = e.touches[0].clientX;
          current.y = e.touches[0].clientY;
        });

        canvas.addEventListener('touchend', () => { drawing = false; });
      </script>
    </body>
    </html>
  `;

  return (
    <View style={s.container}>
      <WebView
        ref={webviewRef}
        originWhitelist={['*']}
        source={{ html }}
        style={s.webview}
        startInLoadingState={true}
        renderLoading={() => <ActivityIndicator style={s.loader} color="#3b82f6" />}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, width: '100%', height: '100%', backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden' },
  webview: { flex: 1 },
  loader: { position: 'absolute', top: '50%', left: '50%', marginLeft: -10, marginTop: -10 }
});
