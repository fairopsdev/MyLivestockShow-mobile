import { router } from 'expo-router';

// Where a notification opens in the app (data.screen comes from Fair Central).
export function openFromNotification(data: Record<string, string>) {
  // "Your classes are set" (Class breaks): Home shows them.
  if (data.kind === 'class_breaks') return router.navigate('/');
  switch (data.screen) {
    case 'entry':
      if (data.entry_id) return router.push({ pathname: '/entry/[id]', params: { id: data.entry_id } });
      break;
    case 'conversation':
      if (data.conversation_id) return router.push({ pathname: '/messages/[id]', params: { id: data.conversation_id } });
      break;
    case 'documents':
      return router.push('/documents');
    case 'ring':
      return router.navigate({ pathname: '/live', params: { tab: 'ring', fair: data.organization_id || '' } });
    case 'results':
      return router.navigate({ pathname: '/live', params: { tab: 'results', fair: data.organization_id || '' } });
    case 'weigh_in':
      return router.navigate('/weigh-in');
    // Premium sale: sale night shows on Home.
    case 'sale':
      return router.navigate('/');
    // Staff chat and office alerts (team_chat, office_conversation) open in the
    // Fair Central app; here they show in the notification list.
  }
  router.push('/notifications');
}
