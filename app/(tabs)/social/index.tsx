import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import StoriesScreen from '../../../src/components/social/StoriesScreen';
import PostsScreen from '../../../src/components/social/PostsScreen';
import PollsScreen from '../../../src/components/social/PollsScreen';
import { useTheme } from '../../../src/hooks/useTheme';

export default function SocialIndexScreen() {
  const [activeTab, setActiveTab] = useState('Stories');
  const { isDark, colors } = useTheme();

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
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle={colors.statusBar} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[styles.tabBar, { backgroundColor: colors.headerBg, borderBottomColor: colors.headerBorder }]}>
        {['Stories', 'Posts', 'Polls'].map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tab, activeTab === tab && styles.activeTab]}
            onPress={() => setActiveTab(tab)}
          >
            <Text
              style={[
                styles.tabText,
                { color: colors.textMuted },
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
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  tabBar: {
    flexDirection: 'row',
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

