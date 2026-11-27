import { Stack } from 'expo-router';

export default function DocumentsLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" options={{ title: 'Documents' }} />
      <Stack.Screen name="new" options={{ title: 'Upload Document' }} />
    </Stack>
  );
}
