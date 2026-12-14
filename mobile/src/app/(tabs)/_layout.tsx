import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { ColorValue, useWindowDimensions } from 'react-native';
import { colors } from '@/lib/theme';

type Icon = keyof typeof Ionicons.glyphMap;
const icon = (name: Icon, active: Icon) => ({ color, focused }: { color: ColorValue; focused: boolean }) =>
  <Ionicons name={focused ? active : name} size={22} color={String(color ?? '')} />;

// Stories 12-14: a bottom tab bar on phones; a sidebar on tablets and computers (900 px and wider).
export default function TabsLayout() {
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.accentDark,
      tabBarInactiveTintColor: colors.muted,
      tabBarPosition: wide ? 'left' : 'bottom',
      tabBarVariant: wide ? 'material' : 'uikit',
      tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
      tabBarStyle: { backgroundColor: colors.panel, borderColor: colors.line },
      sceneStyle: { backgroundColor: colors.bg },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Chat', tabBarIcon: icon('chatbubbles-outline', 'chatbubbles') }} />
      <Tabs.Screen name="calendar" options={{ title: 'Calendar', tabBarIcon: icon('calendar-outline', 'calendar') }} />
      <Tabs.Screen name="closet" options={{ title: 'Closet', tabBarIcon: icon('shirt-outline', 'shirt') }} />
      <Tabs.Screen name="history" options={{ title: 'History', tabBarIcon: icon('time-outline', 'time') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('person-circle-outline', 'person-circle') }} />
    </Tabs>
  );
}
