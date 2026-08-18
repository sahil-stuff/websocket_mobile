import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import StoriesScreen from '../../../src/components/social/StoriesScreen';
import PostsScreen from '../../../src/components/social/PostsScreen';
import PollsScreen from '../../../src/components/social/PollsScreen';

export default function SocialIndexScreen() {
  const [activeTab, setActiveTab] = useState('Stories');

  const renderContent = () => {
    switch (activeTab) {
      case 'Stories':
        return <StoriesScreen />;
      case 'Posts':
        return <PostsScreen />;
      case 'Polls':
        return <PollsScreen />;
      default:
        return <StoriesScreen />;
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabBar}>
        {['Stories', 'Posts', 'Polls'].map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tab, activeTab === tab && styles.activeTab]}
            onPress={() => setActiveTab(tab)}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === tab && styles.activeTabText,
              ]}
            >
              {tab}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.content}>
        {renderContent()}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  tabBar: {
    flexDirection: 'row',
    paddingTop: 48,
    backgroundColor: '#090d16',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  activeTab: {
    borderBottomWidth: 2,
    borderBottomColor: '#0d59f2',
  },
  tabText: {
    color: '#64748b',
    fontWeight: 'bold',
  },
  activeTabText: {
    color: '#0d59f2',
  },
  content: {
    flex: 1,
  },
});
