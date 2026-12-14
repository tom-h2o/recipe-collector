export const DAILY_LIMIT = 100;

/**
 * Endpoints logged to gemini_logs that must not count against the AI
 * allowance. find-image is an Unsplash search, recorded for visibility and for
 * its own separate limit. health-check is the admin System tab's probes: real
 * Gemini calls, logged so they can be seen, but run on purpose to test the
 * service rather than to do work, so they cost none of the hundred.
 */
export const NON_AI_ENDPOINTS = ['find-image', 'health-check'] as const;

/**
 * Pictures a person may have painted at once in a day, on top of the unit each
 * painting takes from DAILY_LIMIT: a painting costs about 14 cents, a hundred
 * times a text call, so the hundred alone would let one person spend about
 * 14 $ a day. Counted in ai_usage under PICTURE_BUCKET, which is also the
 * endpoint every painting is logged as, so the first count of the day starts
 * from the log. Batch pictures and the first scene after tagging are nobody's
 * tap and do not count.
 */
export const PICTURE_DAILY_LIMIT = 20;
export const PICTURE_BUCKET = 'sketch';
