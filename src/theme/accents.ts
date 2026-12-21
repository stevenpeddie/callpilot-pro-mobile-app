/**
 * Go-Live pack (29 Dec 2026) accent meanings. The only accent colours are
 * AI Blue, Mint, Amber and Red; writing is never coloured (black/white, and
 * white on any coloured fill). Use these maps instead of picking colours.
 */
export const ACCENT = {
  /** SMS, Call buttons, selected tab/filter, outgoing arrow, unread dot, primary buttons. */
  aiBlue: '#1463FF',
  /** WhatsApp, Available/Online, Answered/Connected, received arrow, New Order/Booking. */
  mint: '#2EC4A0',
  /** Email, voicemail arrow, Rates Quote, expiry within 90 days, Poor Connection. */
  amber: '#F07A1A',
  /** Missed/no answer, End Call, Not Saved, badges, Recording dot, Offline. */
  red: '#E03131',
} as const;

export type ChannelKey = 'whatsapp' | 'sms' | 'email';

export const CHANNEL_COLOUR: Record<ChannelKey, string> = {
  whatsapp: ACCENT.mint,
  sms: ACCENT.aiBlue,
  email: ACCENT.amber,
};

export const CHANNEL_LABEL: Record<ChannelKey, string> = {
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  email: 'Email',
};

export type CallArrowKind = 'outgoing' | 'received' | 'missed' | 'no_answer' | 'voicemail';

/** Calls list arrows: outgoing AI Blue ↗, received Mint ↙, missed/no answer Red, voicemail Amber. */
export const CALL_ARROW: Record<CallArrowKind, { direction: 'out' | 'in'; colour: string; label: string }> = {
  outgoing: { direction: 'out', colour: ACCENT.aiBlue, label: 'Outgoing' },
  received: { direction: 'in', colour: ACCENT.mint, label: 'Received' },
  missed: { direction: 'in', colour: ACCENT.red, label: 'Missed' },
  no_answer: { direction: 'out', colour: ACCENT.red, label: 'No answer' },
  voicemail: { direction: 'in', colour: ACCENT.amber, label: 'Voicemail' },
};
