export const asNonEmptyString = (value, field, maxLength = 255) => {
  if (typeof value !== 'string') throw new TypeError(`${field} must be a string`)
  const normalized = value.trim()
  if (!normalized || normalized.length > maxLength) throw new TypeError(`${field} is invalid`)
  return normalized
}

export const asBoolean = (value, field) => {
  if (typeof value !== 'boolean') throw new TypeError(`${field} must be a boolean`)
  return value
}

export const asInteger = (value, field, min, max) => {
  if (!Number.isInteger(value) || value < min || value > max) throw new TypeError(`${field} is invalid`)
  return value
}

export const isValidationError = (error) => error instanceof TypeError

