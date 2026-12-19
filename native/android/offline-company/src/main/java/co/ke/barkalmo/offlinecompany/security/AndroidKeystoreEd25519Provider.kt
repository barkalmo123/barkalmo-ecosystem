package co.ke.barkalmo.offlinecompany.security

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.GeneralSecurityException
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyFactory
import java.security.PrivateKey
import android.security.keystore.KeyInfo
import java.security.KeyStore
import java.security.Signature
import java.util.Base64
import java.util.UUID

/**
 * Android Keystore-backed Ed25519 identity provider for Offline Company.
 *
 * This deliberately has no software-key or file-storage fallback. Several Android
 * Keystore implementations do not expose Ed25519; on those devices key creation
 * fails and the app must remain locked until a supported provider is available.
 *
 * The returned handle is an alias, not key material. Never return PrivateKey.encoded.
 */
class AndroidKeystoreEd25519Provider(
    private val aliasPrefix: String = "barkalmo.offline-company.device."
) {
    data class DeviceIdentity(val keyHandle: String, val publicKeyPem: String)

    companion object {
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val ALGORITHM = "Ed25519"
        private const val MIN_API = 28
    }

    private fun requireSupportedRuntime() {
        check(Build.VERSION.SDK_INT >= MIN_API) {
            "Android API $MIN_API or newer is required for the Ed25519 provider."
        }
    }

    private fun keyStore(): KeyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply {
        load(null)
    }

    private fun validateHandle(handle: String): String {
        require(handle.startsWith(aliasPrefix) && handle.length <= 160) {
            "Invalid Offline Company device-key handle."
        }
        require(handle.removePrefix(aliasPrefix).matches(Regex("[a-f0-9-]{36}"))) {
            "Invalid Offline Company device-key handle."
        }
        return handle
    }

    @Synchronized
    fun createIdentity(): DeviceIdentity {
        requireSupportedRuntime()
        try {
            val alias = aliasPrefix + UUID.randomUUID().toString()
            val generator = KeyPairGenerator.getInstance(ALGORITHM, ANDROID_KEYSTORE)
            generator.initialize(
                KeyGenParameterSpec.Builder(
                    alias,
                    KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY
                ).setDigests(KeyProperties.DIGEST_NONE).build()
            )
            val pair: KeyPair = generator.generateKeyPair()

            // Confirm the Android Keystore can retrieve the public/private pair by alias.
            val stored = keyStore().getKey(alias, null) as? PrivateKey
                ?: throw GeneralSecurityException("Android Keystore did not retain the generated private key.")
            val keyInfo = KeyFactory.getInstance(ALGORITHM, ANDROID_KEYSTORE)
                .getKeySpec(stored, KeyInfo::class.java)
            check(keyInfo.isInsideSecureHardware) {
                "The generated device key is not protected by secure hardware."
            }
            return DeviceIdentity(alias, toPem(pair.public.encoded))
        } catch (error: Exception) {
            throw IllegalStateException(
                "This Android device does not provide the required non-exportable Ed25519 Keystore operation. Offline Company activation is unavailable.",
                error
            )
        }
    }

    fun publicKeyPem(keyHandle: String): String {
        requireSupportedRuntime()
        val alias = validateHandle(keyHandle)
        try {
            val pair = keyStore().getKey(alias, null)
                ?: throw GeneralSecurityException("Device key is missing from Android Keystore.")
            val certificate = keyStore().getCertificate(alias)
                ?: throw GeneralSecurityException("Device public-key certificate is missing.")
            check(pair.algorithm.equals(ALGORITHM, ignoreCase = true)) {
                "Stored device key uses an unsupported algorithm."
            }
            return toPem(certificate.publicKey.encoded)
        } catch (error: Exception) {
            throw IllegalStateException("Unable to read the Offline Company device public key.", error)
        }
    }

    fun signChallenge(keyHandle: String, challenge: String): String {
        requireSupportedRuntime()
        val alias = validateHandle(keyHandle)
        require(challenge.length in 16..8192) { "Invalid server challenge." }
        try {
            val privateKey = keyStore().getKey(alias, null)
                ?: throw GeneralSecurityException("Device private key is missing from Android Keystore.")
            check(privateKey.algorithm.equals(ALGORITHM, ignoreCase = true)) {
                "Stored device key uses an unsupported algorithm."
            }
            val signer = Signature.getInstance(ALGORITHM, ANDROID_KEYSTORE)
            signer.initSign(privateKey as java.security.PrivateKey)
            signer.update(challenge.toByteArray(Charsets.UTF_8))
            return Base64.getUrlEncoder().withoutPadding().encodeToString(signer.sign())
        } catch (error: Exception) {
            throw IllegalStateException("Android Keystore could not sign the device challenge.", error)
        }
    }

    private fun toPem(encoded: ByteArray): String {
        val body = Base64.getMimeEncoder(64, byteArrayOf(10)).encodeToString(encoded)
        return "-----BEGIN PUBLIC KEY-----\n$body\n-----END PUBLIC KEY-----"
    }
}
