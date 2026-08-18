export const SocialAPI = {
  fetchStories: async () => {
    // Mock API call
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve([{ id: '1', userId: 'user1', mediaUrl: 'https://example.com/story1.jpg', createdAt: new Date().toISOString() }]);
      }, 1000);
    });
  },

  fetchPosts: async () => {
    // Mock API call
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve([{ id: '1', userId: 'user1', content: 'Hello World!', likes: 10 }]);
      }, 1000);
    });
  },

  fetchPolls: async () => {
    // Mock API call
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve([{ id: '1', question: 'Favorite color?', options: [{ id: 'o1', text: 'Red', votes: 5 }, { id: 'o2', text: 'Blue', votes: 8 }] }]);
      }, 1000);
    });
  },
};
