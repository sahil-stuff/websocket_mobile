const axios = require('axios');
const BASE_URL = 'https://websocket-chat-app-docker.onrender.com/api';

async function run() {
  try {
    console.log('1. Authenticating l3user2...');
    const l3user2Login = await axios.post(`${BASE_URL}/auth/login`, {
      email: '2@level3test.com',
      password: 'password123'
    });
    const token2 = l3user2Login.data.data?.token || l3user2Login.data.token;
    const user2 = l3user2Login.data.data?.user || l3user2Login.data.user;
    console.log('l3user2 logged in:', user2.handle, user2._id);

    console.log('\n2. Authenticating l3user1...');
    const l3user1Login = await axios.post(`${BASE_URL}/auth/login`, {
      email: '1@level3test.com',
      password: 'password123'
    });
    const token1 = l3user1Login.data.data?.token || l3user1Login.data.token;
    const user1 = l3user1Login.data.data?.user || l3user1Login.data.user;
    console.log('l3user1 logged in:', user1.handle, user1._id);

    // --- Mutation A: Post comment on 6ad9fe97a55417e31526d748 as l3user2 ---
    console.log('\n3. Creating authorized post comment as l3user2...');
    const commentRes = await axios.post(
      `${BASE_URL}/posts/6ad9fe97a55417e31526d748/comments`,
      { content: 'Test comment from L3 User2 for Batch 2A verification' },
      { headers: { Authorization: `Bearer ${token2}` } }
    );
    console.log('Comment created successfully:', commentRes.data.data?.comment?._id);

    // --- Mutation B.1: Establish direct conversation between l3user1 and l3user2 ---
    console.log('\n4. Getting or creating direct conversation between l3user1 and l3user2...');
    const chatRes = await axios.post(
      `${BASE_URL}/chats/individual`,
      { userId: user2._id },
      { headers: { Authorization: `Bearer ${token1}` } }
    );
    const directChat = chatRes.data.data?.chat || chatRes.data.data || chatRes.data.chat;
    const chatId = directChat._id;
    console.log('Direct chat established with ID:', chatId);

    // --- Mutation B.2: Direct message from l3user2 to l3user1 ---
    console.log('\n5. Creating direct message from l3user2 to l3user1...');
    const msg1Res = await axios.post(
      `${BASE_URL}/messages`,
      {
        chatId: chatId,
        content: 'Hello l3user1, this is l3user2 in direct chat!',
        type: 'text'
      },
      { headers: { Authorization: `Bearer ${token2}` } }
    );
    const msg1 = msg1Res.data.data?.message || msg1Res.data.message;
    console.log('Direct message created with ID:', msg1._id, 'from sender:', msg1.sender);

    // --- Mutation B.3: Reply message from l3user1 quoting l3user2's message ---
    console.log('\n6. Creating reply message from l3user1 quoting l3user2...');
    const msg2Res = await axios.post(
      `${BASE_URL}/messages`,
      {
        chatId: chatId,
        content: 'Replying to your direct message!',
        type: 'text',
        replyTo: msg1._id
      },
      { headers: { Authorization: `Bearer ${token1}` } }
    );
    const msg2 = msg2Res.data.data?.message || msg2Res.data.message;
    console.log('Reply message created with ID:', msg2._id, 'replyTo:', msg2.replyTo);

    console.log('\n✅ All authorized Batch 2A test-data operations completed cleanly.');
  } catch (err) {
    console.error('Mutation error:', err.response?.status, err.response?.data || err.message);
  }
}

run();
