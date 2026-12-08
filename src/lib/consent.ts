// The exact wording a customer agrees to. Stored with every subscription and
// reused for the 10DLC campaign's opt-in description, so keep them in sync.
export function consentText(districtName: string) {
  return (
    `I agree to receive text message alerts from ${districtName} about water service ` +
    `at the address above, such as outages, boil advisories and service updates. ` +
    `Message frequency varies. Message and data rates may apply. ` +
    `Reply HELP for help or STOP to opt out at any time. Consent is not a condition of service.`
  );
}

export function confirmationText(prefix: string, address: string) {
  return (
    `${prefix}: You're signed up for water alerts for ${address}. ` +
    `Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to opt out.`
  );
}
