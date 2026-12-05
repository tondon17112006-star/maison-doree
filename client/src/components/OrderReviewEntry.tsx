import { useQuery } from '@tanstack/react-query';
import { useSession } from '../hooks/useSession';
import { getOrderReviews } from '../services/reviews';
import '../styles/customer-navigation.css';

// Read the existing owner-only review query; share its cache with OrderReviews.
export function OrderReviewEntry({ orderId }: { orderId: string }) {
  const { user } = useSession();
  const query = useQuery({ queryKey: ['reviews', 'order', user?.id, orderId], queryFn: () => getOrderReviews(orderId), enabled: user?.roleCode === 'CUSTOMER' });
  if (user?.roleCode !== 'CUSTOMER' || !query.data?.eligible || query.isError) return null;
  const targets = query.data.targets;
  const label = targets.some(target => !target.review) ? 'Viết đánh giá'
    : targets.some(target => target.review?.canEdit) ? 'Sửa đánh giá' : 'Xem đánh giá';
  return <a className="button button-outline order-review-entry" href="#danh-gia-don-hang">{label}</a>;
}
