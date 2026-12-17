export const MAX_POSTGRES_INT = 2_147_483_647;
export const MAX_PRODUCT_PRICE = 9_999_999_999.99;
export const MAX_ORDER_AMOUNT = '999999999999.99';

export function hasAtMostDecimalPlaces(value: number, places: number): boolean {
  const [coefficient, exponentText] = value.toString().toLowerCase().split('e');
  const decimalPlaces = coefficient.split('.')[1]?.length ?? 0;
  const exponent = exponentText === undefined ? 0 : Number(exponentText);

  return Number.isInteger(exponent) && decimalPlaces - exponent <= places;
}
