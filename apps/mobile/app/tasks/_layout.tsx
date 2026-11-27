import { Stack } from 'expo-router';

export default function TasksLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" options={{ title: 'Tasks' }} />
      <Stack.Screen name="new" options={{ title: 'New Task' }} />
      <Stack.Screen name="edit" options={{ title: 'Edit Task' }} />
    </Stack>
  );
}
