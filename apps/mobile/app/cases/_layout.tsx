import { Stack } from 'expo-router';

export default function CasesLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="[id]" options={{ title: 'Case Details' }} />
      <Stack.Screen name="new" options={{ title: 'New Case' }} />
      <Stack.Screen name="edit" options={{ title: 'Edit Case' }} />
    </Stack>
  );
}
