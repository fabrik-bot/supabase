import { describe, it, expect } from 'vitest'

import { getPhoneProviderValidationSchema } from '../AuthProvidersFormValidation'

// Minimal ProjectAuthConfigData shape needed for getPhoneProviderValidationSchema
const baseConfig = {
  HOOK_SEND_SMS_ENABLED: false,
} as any

// ---------------------------------------------------------------------------
// Helper: build a minimal valid Twilio-enabled payload with a given SMS_TEMPLATE
// ---------------------------------------------------------------------------
const makeTwilioPayload = (smsTemplate: string) => ({
  EXTERNAL_PHONE_ENABLED: true,
  SMS_PROVIDER: 'twilio',
  SMS_TWILIO_ACCOUNT_SID: 'AC_test_account_sid',
  SMS_TWILIO_AUTH_TOKEN: 'test_auth_token_value',
  SMS_TWILIO_MESSAGE_SERVICE_SID: 'MG_test_service_sid',
  SMS_OTP_EXP: 60,
  SMS_OTP_LENGTH: 6,
  SMS_TEMPLATE: smsTemplate,
  SMS_TEST_OTP: '',
  SMS_TEST_OTP_VALID_UNTIL: undefined,
  SMS_AUTOCONFIRM: false,
  // partial fields for other providers — must be present but can be empty
  SMS_TWILIO_CONTENT_SID: '',
  SMS_TWILIO_VERIFY_ACCOUNT_SID: '',
  SMS_TWILIO_VERIFY_AUTH_TOKEN: '',
  SMS_TWILIO_VERIFY_MESSAGE_SERVICE_SID: '',
  SMS_MESSAGEBIRD_ACCESS_KEY: '',
  SMS_MESSAGEBIRD_ORIGINATOR: '',
  SMS_VONAGE_API_KEY: '',
  SMS_VONAGE_API_SECRET: '',
  SMS_VONAGE_FROM: '',
  SMS_TEXTLOCAL_API_KEY: '',
  SMS_TEXTLOCAL_SENDER: '',
})

describe('SMS_TEMPLATE Zod schema', () => {
  it('accepts a plain SMS template string without newlines', () => {
    const schema = getPhoneProviderValidationSchema(baseConfig)
    const result = schema.safeParse(makeTwilioPayload('Your OTP is {{ .Code }}'))
    expect(result.success).toBe(true)
  })

  it('accepts an SMS template string that contains a single newline', () => {
    const schema = getPhoneProviderValidationSchema(baseConfig)
    const result = schema.safeParse(
      makeTwilioPayload('Your OTP is {{ .Code }}\nFrom Acme Corp')
    )
    expect(result.success).toBe(true)
  })

  it('accepts an SMS template with multiple newlines (WebOTP-style)', () => {
    const schema = getPhoneProviderValidationSchema(baseConfig)
    const result = schema.safeParse(
      makeTwilioPayload('Your OTP is {{ .Code }}\n\nFrom Acme Corp')
    )
    expect(result.success).toBe(true)
  })

  it('preserves newlines in the validated output — does not strip them', () => {
    const schema = getPhoneProviderValidationSchema(baseConfig)
    const templateWithNewlines = 'Your OTP is {{ .Code }}\n\nFrom Acme Corp'
    const result = schema.safeParse(makeTwilioPayload(templateWithNewlines))

    expect(result.success).toBe(true)
    if (result.success) {
      expect((result.data as any).SMS_TEMPLATE).toBe(templateWithNewlines)
    }
  })

  it('accepts an SMS template with Windows-style line endings (CRLF)', () => {
    const schema = getPhoneProviderValidationSchema(baseConfig)
    const result = schema.safeParse(
      makeTwilioPayload('Your OTP is {{ .Code }}\r\nFrom Acme Corp')
    )
    expect(result.success).toBe(true)
  })

  it('preserves Windows-style line endings in the validated output', () => {
    const schema = getPhoneProviderValidationSchema(baseConfig)
    const templateWithCRLF = 'Your OTP is {{ .Code }}\r\nFrom Acme Corp'
    const result = schema.safeParse(makeTwilioPayload(templateWithCRLF))

    expect(result.success).toBe(true)
    if (result.success) {
      expect((result.data as any).SMS_TEMPLATE).toBe(templateWithCRLF)
    }
  })
})

// ---------------------------------------------------------------------------
// onSubmit logic — isolated from React to avoid component rendering overhead
// ---------------------------------------------------------------------------
describe('ProviderForm onSubmit payload transformation', () => {
  // Replicate the exact logic from ProviderForm.tsx onSubmit (lines 127-131):
  //   const payload = { ...values }
  //   Object.keys(values).map((x: string) => {
  //     if (doubleNegativeKeys.includes(x)) payload[x] = !values[x]
  //     if (payload[x] === '') payload[x] = null
  //   })
  const doubleNegativeKeys = ['SMS_AUTOCONFIRM']

  const simulateOnSubmit = (values: Record<string, unknown>) => {
    const payload = { ...values }
    Object.keys(values).forEach((x: string) => {
      if (doubleNegativeKeys.includes(x)) (payload as any)[x] = !(values as any)[x]
      if ((payload as any)[x] === '') (payload as any)[x] = null
    })
    return payload
  }

  it('preserves a newline in SMS_TEMPLATE — does not convert it to null', () => {
    const values = {
      SMS_TEMPLATE: 'Your OTP is {{ .Code }}\nFrom Acme',
    }
    const payload = simulateOnSubmit(values)
    expect(payload.SMS_TEMPLATE).toBe('Your OTP is {{ .Code }}\nFrom Acme')
  })

  it('preserves multiple newlines in SMS_TEMPLATE (WebOTP format)', () => {
    const values = {
      SMS_TEMPLATE: 'Your OTP is {{ .Code }}\n\nFrom Acme',
    }
    const payload = simulateOnSubmit(values)
    expect(payload.SMS_TEMPLATE).toBe('Your OTP is {{ .Code }}\n\nFrom Acme')
  })

  it('converts an empty SMS_TEMPLATE to null (existing intended behaviour)', () => {
    const values = {
      SMS_TEMPLATE: '',
    }
    const payload = simulateOnSubmit(values)
    expect(payload.SMS_TEMPLATE).toBeNull()
  })

  it('does not alter other fields when SMS_TEMPLATE contains newlines', () => {
    const values = {
      SMS_PROVIDER: 'twilio',
      SMS_TEMPLATE: 'OTP: {{ .Code }}\n\nAcme Corp',
      SMS_AUTOCONFIRM: false,
    }
    const payload = simulateOnSubmit(values)

    // SMS_AUTOCONFIRM is a double-negative key: false → true (phone confirmations disabled means autoconfirm=true)
    expect(payload.SMS_AUTOCONFIRM).toBe(true)
    expect(payload.SMS_PROVIDER).toBe('twilio')
    expect(payload.SMS_TEMPLATE).toBe('OTP: {{ .Code }}\n\nAcme Corp')
  })
})
