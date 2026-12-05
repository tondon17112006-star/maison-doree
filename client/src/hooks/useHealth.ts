import { useQuery } from '@tanstack/react-query';
import { fetchHealth, fetchReadiness } from '../services/health';

export function useHealth(refetchInterval: number | false = false) {
  const health = useQuery({ queryKey: ['health'], queryFn: fetchHealth, retry: false, refetchInterval });
  const readiness = useQuery({ queryKey: ['health', 'ready'], queryFn: fetchReadiness, retry: false, refetchInterval });
  return { health, readiness };
}
