/**
 * Generates the key pair that signs Web Push messages (free; no account needed).
 * Put the output in .env.local / your host's environment. Keep the private key secret.
 * Changing keys later means every device has to turn notifications on again.
 */
import webpush from "web-push";

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log("VAPID_SUBJECT=mailto:you@example.com   # a contact address push services can use if something goes wrong");
