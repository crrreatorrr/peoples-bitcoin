/**
 * The words every game shows for the import question. `question` is plain text with the account's name
 * in it: put it on the page as text, never as HTML. `later` is a third button that only closes the question:
 * it calls nothing, so a later visit asks again. After the answer: `IMPORT_TEXT[await offer.accept()]`.
 */
export const IMPORT_TEXT = Object.freeze({
    question({ accountName, summary }) {
        const what = summary.length ? ` ${summary.join(', ')}.` : '';
        return `Add progress from this device to ${accountName}?${what} You can do this once for each game. If you choose Not mine, we will not ask again on this device.`;
    },
    accept: 'Add it',
    decline: 'Not mine',
    later: 'Ask me later',
    imported: 'Added to your account.',
    pending: 'Added on this device. The hub does not have all of it yet. The game tries again by itself.',
    failed: 'Nothing was added. Try again later.',
});
