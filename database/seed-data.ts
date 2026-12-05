import { createHash } from 'node:crypto';

/** Stable IDs keep repeat runs from creating a second set of demo records. */
export function demoId(kind: string, key: string): string {
  const hex = createHash('sha256').update(`MaisonDoree:Prompt02:${kind}:${key}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export const demoImageUrl = '/images/demo-dish.svg';

export const demoCategories = [
  { slug: 'khai-vi', name: 'Khai vị' },
  { slug: 'sup', name: 'Súp' },
  { slug: 'mon-a', name: 'Món Á' },
  { slug: 'mon-au', name: 'Món Âu' },
  { slug: 'trang-mieng', name: 'Tráng miệng' },
  { slug: 'do-uong', name: 'Đồ uống' },
] as const;

interface DemoMenuItem {
  slug: string;
  name: string;
  categorySlug: typeof demoCategories[number]['slug'];
  cuisineType: 'ASIAN' | 'EUROPEAN' | 'FUSION' | 'OTHER';
  price: string;
  description: string;
  ingredients: string;
}

/** Prices, recipes and image assets are explicitly development/demo content. */
export const demoMenuItems: readonly DemoMenuItem[] = [
  { slug: 'goi-ngo-sen-tom-thit', name: 'Gỏi ngó sen tôm thịt', categorySlug: 'khai-vi', cuisineType: 'ASIAN', price: '68000', description: 'Ngó sen giòn trộn tôm, thịt và rau thơm. Mô tả minh họa cho đồ án.', ingredients: 'Ngó sen, tôm, thịt heo, rau thơm, nước mắm.' },
  { slug: 'cha-gio-hai-san', name: 'Chả giò hải sản', categorySlug: 'khai-vi', cuisineType: 'ASIAN', price: '79000', description: 'Chả giò vỏ giòn với nhân hải sản và rau củ. Dữ liệu demo.', ingredients: 'Bánh tráng, tôm, mực, cà rốt, nấm.' },
  { slug: 'bruschetta-ca-chua', name: 'Bruschetta cà chua', categorySlug: 'khai-vi', cuisineType: 'EUROPEAN', price: '65000', description: 'Bánh mì nướng dùng cùng cà chua và húng quế. Dữ liệu demo.', ingredients: 'Bánh mì, cà chua, húng quế, dầu ô liu.' },
  { slug: 'salad-caesar', name: 'Salad César', categorySlug: 'khai-vi', cuisineType: 'EUROPEAN', price: '95000', description: 'Xà lách giòn, bánh mì nướng và sốt César. Dữ liệu demo.', ingredients: 'Xà lách, bánh mì, phô mai, trứng, sốt César.' },
  { slug: 'carpaccio-bo', name: 'Carpaccio bò', categorySlug: 'khai-vi', cuisineType: 'EUROPEAN', price: '135000', description: 'Bò thái mỏng phối rau rocket và phô mai. Công thức minh họa.', ingredients: 'Thịt bò, rau rocket, phô mai, chanh, dầu ô liu.' },
  { slug: 'sup-bi-do-kem', name: 'Súp bí đỏ kem', categorySlug: 'sup', cuisineType: 'EUROPEAN', price: '69000', description: 'Súp bí đỏ xay mịn với kem sữa. Dữ liệu demo.', ingredients: 'Bí đỏ, hành tây, kem sữa, nước rau củ.' },
  { slug: 'sup-hai-san-chua-cay', name: 'Súp hải sản chua cay', categorySlug: 'sup', cuisineType: 'ASIAN', price: '85000', description: 'Súp hải sản mang vị chua cay nhẹ. Dữ liệu demo.', ingredients: 'Tôm, mực, nấm, cà chua, sả, chanh.' },
  { slug: 'sup-hanh-tay', name: 'Súp hành tây', categorySlug: 'sup', cuisineType: 'EUROPEAN', price: '95000', description: 'Hành tây nấu chậm dùng cùng bánh mì và phô mai. Dữ liệu demo.', ingredients: 'Hành tây, nước dùng, bánh mì, phô mai.' },
  { slug: 'sup-ga-ngo-nam', name: 'Súp gà ngô nấm', categorySlug: 'sup', cuisineType: 'ASIAN', price: '65000', description: 'Súp gà với ngô ngọt và nấm thái nhỏ. Dữ liệu demo.', ingredients: 'Thịt gà, ngô, nấm, trứng, nước dùng.' },
  { slug: 'sup-kem-nam', name: 'Súp kem nấm', categorySlug: 'sup', cuisineType: 'EUROPEAN', price: '79000', description: 'Nấm xay cùng kem tạo kết cấu mềm mịn. Dữ liệu demo.', ingredients: 'Nấm, hành tây, bơ, kem sữa, nước rau củ.' },
  { slug: 'com-chien-hai-san', name: 'Cơm chiên hải sản', categorySlug: 'mon-a', cuisineType: 'ASIAN', price: '129000', description: 'Cơm chiên tơi với hải sản và rau củ. Dữ liệu demo.', ingredients: 'Gạo, tôm, mực, trứng, đậu Hà Lan, cà rốt.' },
  { slug: 'ca-hoi-sot-teriyaki', name: 'Cá hồi sốt teriyaki', categorySlug: 'mon-a', cuisineType: 'ASIAN', price: '249000', description: 'Cá hồi áp chảo phủ sốt teriyaki. Dữ liệu demo.', ingredients: 'Cá hồi, xì dầu, gừng, mè, rau theo mùa.' },
  { slug: 'bo-luc-lac', name: 'Bò lúc lắc', categorySlug: 'mon-a', cuisineType: 'ASIAN', price: '219000', description: 'Bò xào nhanh cùng ớt chuông và hành tây. Dữ liệu demo.', ingredients: 'Thịt bò, ớt chuông, hành tây, xì dầu.' },
  { slug: 'vit-quay-sot-cam', name: 'Vịt quay sốt cam', categorySlug: 'mon-a', cuisineType: 'FUSION', price: '235000', description: 'Vịt quay kết hợp sốt cam và rau củ. Công thức giao thoa minh họa.', ingredients: 'Thịt vịt, cam, mật ong, rau củ.' },
  { slug: 'mi-xao-gion-hai-san', name: 'Mì xào giòn hải sản', categorySlug: 'mon-a', cuisineType: 'ASIAN', price: '149000', description: 'Mì giòn dùng với hải sản và rau xào. Dữ liệu demo.', ingredients: 'Mì, tôm, mực, cải thìa, cà rốt, nấm.' },
  { slug: 'bo-than-sot-tieu', name: 'Bò thăn áp chảo sốt tiêu', categorySlug: 'mon-au', cuisineType: 'EUROPEAN', price: '349000', description: 'Bò thăn áp chảo dùng với sốt tiêu và rau củ. Dữ liệu demo.', ingredients: 'Thịt bò, tiêu, bơ, khoai tây, rau củ.' },
  { slug: 'uc-vit-sot-vang-do', name: 'Ức vịt sốt vang đỏ', categorySlug: 'mon-au', cuisineType: 'EUROPEAN', price: '289000', description: 'Ức vịt áp chảo dùng cùng sốt vang đỏ. Dữ liệu demo.', ingredients: 'Ức vịt, vang đỏ, hành tím, khoai tây.' },
  { slug: 'ca-tuyet-bo-chanh', name: 'Cá tuyết nướng bơ chanh', categorySlug: 'mon-au', cuisineType: 'EUROPEAN', price: '329000', description: 'Cá tuyết nướng với bơ chanh và rau theo mùa. Dữ liệu demo.', ingredients: 'Cá tuyết, bơ, chanh, rau củ.' },
  { slug: 'pasta-kem-nam', name: 'Pasta sốt kem nấm', categorySlug: 'mon-au', cuisineType: 'EUROPEAN', price: '179000', description: 'Pasta trộn sốt kem nấm và phô mai. Dữ liệu demo.', ingredients: 'Pasta, nấm, kem sữa, phô mai, hành tây.' },
  { slug: 'pasta-tom-ca-chua', name: 'Pasta tôm sốt cà chua', categorySlug: 'mon-au', cuisineType: 'EUROPEAN', price: '199000', description: 'Pasta dùng cùng tôm và sốt cà chua. Dữ liệu demo.', ingredients: 'Pasta, tôm, cà chua, tỏi, dầu ô liu.' },
  { slug: 'banh-tiramisu', name: 'Bánh tiramisu', categorySlug: 'trang-mieng', cuisineType: 'EUROPEAN', price: '89000', description: 'Bánh vị cà phê với lớp kem mascarpone. Dữ liệu demo.', ingredients: 'Bánh quy, cà phê, mascarpone, cacao.' },
  { slug: 'kem-chay-vanilla', name: 'Kem cháy vanilla', categorySlug: 'trang-mieng', cuisineType: 'EUROPEAN', price: '79000', description: 'Kem trứng vanilla với lớp đường caramel. Dữ liệu demo.', ingredients: 'Kem sữa, trứng, vanilla, đường.' },
  { slug: 'panna-cotta-dau', name: 'Panna cotta dâu', categorySlug: 'trang-mieng', cuisineType: 'EUROPEAN', price: '69000', description: 'Panna cotta mềm với sốt dâu. Dữ liệu demo.', ingredients: 'Kem sữa, sữa, gelatin, dâu.' },
  { slug: 'mochi-matcha', name: 'Mochi matcha', categorySlug: 'trang-mieng', cuisineType: 'ASIAN', price: '65000', description: 'Bánh mochi nhân kem vị matcha. Dữ liệu demo.', ingredients: 'Bột nếp, matcha, kem sữa, đường.' },
  { slug: 'kem-vanilla', name: 'Kem vanilla', categorySlug: 'trang-mieng', cuisineType: 'EUROPEAN', price: '45000', description: 'Kem vanilla dùng lạnh. Dữ liệu demo.', ingredients: 'Sữa, kem sữa, vanilla, đường.' },
  { slug: 'tra-sen', name: 'Trà sen', categorySlug: 'do-uong', cuisineType: 'ASIAN', price: '49000', description: 'Trà hương sen dùng nóng hoặc lạnh. Dữ liệu demo.', ingredients: 'Trà, hương sen, nước.' },
  { slug: 'tra-dao', name: 'Trà đào', categorySlug: 'do-uong', cuisineType: 'OTHER', price: '55000', description: 'Trà đào dùng với đá và lát đào. Dữ liệu demo.', ingredients: 'Trà, đào, đường, đá.' },
  { slug: 'ca-phe-espresso', name: 'Cà phê espresso', categorySlug: 'do-uong', cuisineType: 'EUROPEAN', price: '45000', description: 'Cà phê espresso pha máy. Dữ liệu demo.', ingredients: 'Cà phê, nước.' },
  { slug: 'soda-chanh', name: 'Soda chanh', categorySlug: 'do-uong', cuisineType: 'OTHER', price: '55000', description: 'Soda chanh tươi dùng lạnh. Dữ liệu demo.', ingredients: 'Nước có gas, chanh, đường, đá.' },
  { slug: 'nuoc-ep-cam', name: 'Nước ép cam', categorySlug: 'do-uong', cuisineType: 'OTHER', price: '65000', description: 'Nước cam ép dùng lạnh. Dữ liệu demo.', ingredients: 'Cam, đá tùy chọn.' },
];

export const demoAreas = [
  { code: 'NORMAL', name: 'Phòng thường', description: 'Khu vực trong nhà — dữ liệu demo.', sortOrder: 1 },
  { code: 'GARDEN', name: 'Sân vườn', description: 'Khu vực ngoài trời — dữ liệu demo.', sortOrder: 2 },
  { code: 'VIP', name: 'VIP', description: 'Khu vực riêng — dữ liệu demo.', sortOrder: 3 },
] as const;

export const demoTables = Array.from({ length: 20 }, (_, index) => ({
  code: `MD-${String(index + 1).padStart(2, '0')}`,
  areaCode: index < 10 ? 'NORMAL' : index < 16 ? 'GARDEN' : 'VIP',
  capacity: [2, 4, 6, 8][index % 4]!,
  minPartySize: 1,
}));

export const demoHours = Array.from({ length: 7 }, (_, dayOfWeek) => ({
  dayOfWeek, opensAtLocal: '11:00', closesAtLocal: '22:00', closesNextDay: false, isClosed: false,
}));

const setting = (key: string, value: string | number | null) => ({ key, value: JSON.stringify({ value, source: 'DEMO_PROMPT_02' }) });
export const demoSettings = [
  setting('restaurant.name', 'Maison Dorée'),
  setting('restaurant.address', null),
  setting('restaurant.phone', null),
  setting('restaurant.email', null),
  setting('business.timeZone', 'Asia/Ho_Chi_Minh'),
  setting('business.hoursSource', 'DEMO — 11:00 đến 22:00, cần nhà hàng xác nhận'),
  setting('booking.durationMinutes', 120),
  setting('booking.bufferBeforeMinutes', 0),
  setting('booking.bufferAfterMinutes', 15),
  setting('delivery.baseFeeVnd', 0),
  setting('demo.notice', 'Dữ liệu phát triển/đồ án; không phải thực đơn, giá, giờ hoạt động hoặc chính sách chính thức.'),
] as const;

export const demoRoles = [
  { code: 'CUSTOMER', name: 'Khách hàng' },
  { code: 'STAFF', name: 'Nhân viên' },
  { code: 'ADMIN', name: 'Quản trị viên' },
] as const;

export const demoUsers = [
  { roleCode: 'ADMIN', email: 'admin@demo.maisondoree.invalid', fullName: 'DEMO — Quản trị Maison Dorée', passwordVariable: 'SEED_ADMIN_PASSWORD' },
  { roleCode: 'STAFF', email: 'staff@demo.maisondoree.invalid', fullName: 'DEMO — Nhân viên Maison Dorée', passwordVariable: 'SEED_STAFF_PASSWORD' },
  { roleCode: 'CUSTOMER', email: 'customer@demo.maisondoree.invalid', fullName: 'DEMO — Khách Maison Dorée', passwordVariable: 'SEED_CUSTOMER_PASSWORD' },
] as const;
