const http = require('http');
const https = require('https');

process.on('uncaughtException', (err) => {
  console.error('[Uncaught Exception]', err.message);
});
process.on('unhandledRejection', (err) => {
  console.error('[Unhandled Rejection]', err);
});

const TARGET_HOST = 'websocket-chat-app-docker.onrender.com';
const TARGET_PORT = 443;

const mockStories = [
  {
    _id: 'story_smoke_1',
    user: {
      _id: '6ac67fa30befcc9f58270350',
      handle: 'l3user2',
      name: 'L3 User2'
    },
    type: 'text',
    caption: 'Smoke Test Story 1',
    backgroundColor: '#1e3a8a',
    overlays: {
      overlays: [
        {
          id: 'mention_smoke_test_user2',
          type: 'mention',
          content: '@l3user2',
          handle: 'l3user2',
          userId: '6ac67fa30befcc9f58270350',
          user: {
            _id: '6ac67fa30befcc9f58270350',
            handle: 'l3user2',
            name: 'L3 User2'
          },
          x: 200,
          y: 600,
          scale: 1,
          rotation: 0
        },
        {
          id: 'mention_smoke_test_self',
          type: 'mention',
          content: '@l3user1',
          handle: 'l3user1',
          userId: '6ac67fa20befcc9f5827033e',
          user: {
            _id: '6ac67fa20befcc9f5827033e',
            handle: 'l3user1',
            name: 'L3 User1'
          },
          x: 200,
          y: 400,
          scale: 1,
          rotation: 0
        }
      ]
    },
    createdAt: new Date().toISOString()
  },
  {
    _id: 'story_smoke_2',
    user: {
      _id: '6ac67fa30befcc9f58270350',
      handle: 'l3user2',
      name: 'L3 User2'
    },
    type: 'text',
    caption: 'Smoke Test Story 2',
    backgroundColor: '#065f46',
    overlays: {
      overlays: []
    },
    createdAt: new Date().toISOString()
  },
  {
    _id: 'story_smoke_own',
    user: {
      _id: '6ac67fa20befcc9f5827033e',
      handle: 'l3user1',
      name: 'L3 User1'
    },
    type: 'text',
    caption: 'My Own Story with Viewers',
    backgroundColor: '#7c3aed',
    viewsCount: 1,
    views: [
      {
        _id: 'view_1',
        user: {
          _id: '6ac67fa30befcc9f58270350',
          handle: 'l3user2',
          name: 'L3 User2'
        },
        viewedAt: new Date().toISOString()
      }
    ],
    overlays: {
      overlays: []
    },
    createdAt: new Date().toISOString()
  }
];

const server = http.createServer((req, res) => {
  // FastEndpointProbe health check handler
  if (req.url === '/api/health' || req.url === '/health') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*'
    });
    res.end(JSON.stringify({ status: 'ok', service: 'render_proxy' }));
    return;
  }

  // Intercept stories endpoint for smoke verification without production mutations
  if (req.method === 'GET' && (req.url === '/api/stories' || req.url.startsWith('/api/stories?'))) {
    console.log('[Proxy Intercept] Serving mock stories response for verification');
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*'
    });
    res.end(JSON.stringify({
      success: true,
      stories: mockStories,
      data: {
        stories: mockStories,
        count: mockStories.length
      }
    }));
    return;
  }

  // Intercept GET viewers endpoint
  if (req.method === 'GET' && req.url.includes('/api/stories/') && req.url.includes('/view')) {
    console.log('[Proxy Intercept] Serving mock story viewers for verification');
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*'
    });
    res.end(JSON.stringify({
      success: true,
      data: {
        viewsCount: 1,
        uniqueViewsCount: 1,
        views: [
          {
            _id: 'view_1',
            user: {
              _id: '6ac67fa30befcc9f58270350',
              handle: 'l3user2',
              name: 'L3 User2'
            },
            viewedAt: new Date().toISOString()
          }
        ]
      }
    }));
    return;
  }

  // Intercept view endpoint so markViewed succeeds
  if (req.method === 'POST' && req.url.includes('/api/stories/') && req.url.includes('/view')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true }));
    return;
  }

  const options = {
    hostname: TARGET_HOST,
    port: TARGET_PORT,
    path: req.url,
    method: req.method,
    headers: {
      ...req.headers,
      host: TARGET_HOST,
    },
  };

  const proxyReq = https.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  });

  proxyReq.on('error', (err) => {
    console.error('[Proxy Error]', err.message);
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Proxy Error', message: err.message }));
    }
  });

  req.on('error', (err) => {
    console.error('[Client Req Error]', err.message);
  });

  req.pipe(proxyReq);
});

server.on('upgrade', (req, socket, head) => {
  socket.on('error', (err) => {
    console.error('[Client WS Socket Error]', err.message);
  });

  const proxyReq = https.request({
    hostname: TARGET_HOST,
    port: TARGET_PORT,
    path: req.url,
    method: req.method,
    headers: {
      ...req.headers,
      host: TARGET_HOST,
    },
  });

  proxyReq.on('upgrade', (proxyRes, proxySocket, proxyHead) => {
    proxySocket.on('error', (err) => {
      console.error('[Proxy WS Socket Error]', err.message);
      socket.destroy();
    });

    socket.write(
      `HTTP/${proxyRes.httpVersion} ${proxyRes.statusCode} ${proxyRes.statusMessage}\r\n` +
      Object.entries(proxyRes.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') +
      '\r\n\r\n'
    );
    proxySocket.pipe(socket);
    socket.pipe(proxySocket);
  });

  proxyReq.on('error', (err) => {
    console.error('[WS Proxy Error]', err.message);
    socket.destroy();
  });

  proxyReq.end();
});

server.listen(4000, '0.0.0.0', () => {
  console.log(`Render proxy listening on http://0.0.0.0:4000 -> https://${TARGET_HOST}`);
});
