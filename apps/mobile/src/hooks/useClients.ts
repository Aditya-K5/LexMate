import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { clientsService, ClientListItem } from '../services/clients.service';

interface UseClientsResult {
  clients: ClientListItem[];
  isLoading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

/**
 * Loads the organization's clients on screen focus, used for case <-> client association.
 */
export function useClients(): UseClientsResult {
  const [clients, setClients] = useState<ClientListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await clientsService.list({ limit: 100 });
      setClients(response.data ?? []);
    } catch (err) {
      setClients([]);
      setError(err instanceof Error ? err.message : 'Unable to load clients');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  return { clients, isLoading, error, reload };
}
