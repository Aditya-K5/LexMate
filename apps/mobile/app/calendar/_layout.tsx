import { Stack } from 'expo-router';

export default function CalendarLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="[id]" options={{ title: 'Hearing Details' }} />
      <Stack.Screen name="new" options={{ title: 'Schedule Hearing' }} />
      <Stack.Screen name="edit" options={{ title: 'Edit Hearing' }} />
    </Stack>
  );
}
