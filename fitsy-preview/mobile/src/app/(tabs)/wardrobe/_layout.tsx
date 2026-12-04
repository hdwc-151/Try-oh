import { Stack } from 'expo-router/stack';

export default function WardrobeLayout() {
  return <Stack screenOptions={{ headerShown: false }}><Stack.Screen name="index" options={{ title: 'Tủ đồ' }}/></Stack>;
}
