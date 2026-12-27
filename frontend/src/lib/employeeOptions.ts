// قوائم منسدلة موحّدة لحقول الموظف (عربية)
// ملاحظة: عند التعديل، أي قيمة قديمة في قاعدة البيانات غير موجودة في القائمة
// تُضاف كخيار إضافي عبر withLegacyOption حتى لا تُمحى عند الحفظ.

export const MARITAL_STATUS_OPTIONS = ['أعزب', 'متزوج', 'أخرى'] as const;

export const JOB_CATEGORY_OPTIONS = [
  'الفئة الأولى',
  'الفئة الثانية',
  'الفئة الثالثة',
  'الفئة الرابعة',
  'الفئة الخامسة',
] as const;

export const DEFAULT_EMPLOYMENT_STATUS = 'قائم على رأس عمله';
export const EMPLOYMENT_STATUS_OPTIONS = [
  'قائم على رأس عمله',
  'إنهاء عقد',
  'استقالة',
  'بحكم المستقيل',
  'نقل',
  'ندب',
  'كف يد',
  'تسريح تأديبي',
  'إعارة',
  'تحت الصرف',
  'طرد',
  'تقاعد',
  'صرف من الخدمة',
  'إجازة بأجر',
  'تسريح طبي',
  'إيفاد',
  'وفاة',
  'تكليف',
  'نقص معلومات',
] as const;

export const SYRIAN_GOVERNORATES = [
  'دمشق',
  'ريف دمشق',
  'حلب',
  'حمص',
  'حماة',
  'اللاذقية',
  'طرطوس',
  'إدلب',
  'درعا',
  'السويداء',
  'القنيطرة',
  'دير الزور',
  'الحسكة',
  'الرقة',
] as const;

/**
 * يُرجع قائمة الخيارات مع الحفاظ على القيمة القديمة (legacy) إن لم تكن ضمن القائمة،
 * حتى لا يؤدي فتح قائمة التعديل إلى مسح قيمة غير معيارية موجودة مسبقاً.
 */
export function withLegacyOption(
  options: readonly string[],
  current: string | null | undefined
): string[] {
  const list = [...options];
  if (current && current.trim() && !list.includes(current)) {
    list.unshift(current);
  }
  return list;
}
