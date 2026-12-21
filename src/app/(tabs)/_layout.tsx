import { Redirect, Tabs } from 'expo-router';
import React, { useEffect } from 'react';
import { Easing } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { BottomTabBar } from '../../components/layout/BottomTabBar';
import { useLiveSync } from '../../hooks/useLiveSync';
import { pullPreferences } from '../../services/preferencesSync';
import { useAuthStore } from '../../store/authStore';

export const unstable_settings = {
  anchor: 'calls',
};

export default function TabsLayout() {
  const stage = useAuthStore((s) => s.stage);
  const reduceMotion = useReducedMotion();
  // Background refresh + local notifications for the whole signed-in area.
  useLiveSync();
  // Server preferences (appearance, sounds, haptics) once per sign-in.
  useEffect(() => {
    if (stage === 'signedIn') void pullPreferences();
  }, [stage]);
  if (stage !== 'signedIn') return <Redirect href="/(auth)/login" />;

  return (
    <Tabs
      backBehavior="initialRoute"
      screenOptions={{
        headerShown: false,
        // Tab change: the new screen fades in and slides 12 px (240 ms,
        // ease-out). Reduce Motion: a plain fade.
        transitionSpec: {
          animation: 'timing',
          config: { duration: reduceMotion ? 200 : 240, easing: Easing.out(Easing.cubic) },
        },
        sceneStyleInterpolator: ({ current }) => ({
          sceneStyle: {
            opacity: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }),
            transform: reduceMotion
              ? []
              : [
                  {
                    translateX: current.progress.interpolate({
                      inputRange: [-1, 0, 1],
                      outputRange: [-12, 0, 12],
                    }),
                  },
                ],
          },
        }),
      }}
      tabBar={(props) => <BottomTabBar {...props} />}
    >
      <Tabs.Screen name="calls" options={{ title: 'Calls' }} />
      <Tabs.Screen name="messages" options={{ title: 'Messages' }} />
      <Tabs.Screen name="contacts" options={{ title: 'Contacts' }} />
      <Tabs.Screen name="alerts" options={{ title: 'Alerts' }} />
      {/* Not shown in the custom bar; opened from the header avatar / status chip. */}
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
