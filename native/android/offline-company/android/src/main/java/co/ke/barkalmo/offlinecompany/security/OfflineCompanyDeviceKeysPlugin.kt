package co.ke.barkalmo.offlinecompany.security

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
internal class CreateIdentityArgs {
    lateinit var algorithm: String
    var extractable: Boolean = true
    lateinit var storage: String
}

@InvokeArg
internal class SignChallengeArgs {
    lateinit var keyHandle: String
    lateinit var challenge: String
}

@InvokeArg
internal class PublicKeyArgs {
    lateinit var keyHandle: String
}

@TauriPlugin
class OfflineCompanyDeviceKeysPlugin(private val activity: Activity) : Plugin(activity) {
    private val provider = AndroidKeystoreEd25519Provider()

    @Command
    fun createIdentity(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(CreateIdentityArgs::class.java)
            require(args.algorithm == "Ed25519" && !args.extractable && args.storage == "os-keystore") {
                "Only non-exportable Ed25519 Android Keystore identities are permitted."
            }
            val identity = provider.createIdentity()
            invoke.resolve(JSObject().apply {
                put("keyHandle", identity.keyHandle)
                put("publicKeyPem", identity.publicKeyPem)
            })
        } catch (error: Exception) {
            invoke.reject(error.message ?: "Android secure device-key creation failed.")
        }
    }

    @Command
    fun signChallenge(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(SignChallengeArgs::class.java)
            val signature = provider.signChallenge(args.keyHandle, args.challenge)
            invoke.resolve(JSObject().apply { put("signature", signature) })
        } catch (error: Exception) {
            invoke.reject(error.message ?: "Android secure device-key signing failed.")
        }
    }

    @Command
    fun getPublicKey(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(PublicKeyArgs::class.java)
            val publicKeyPem = provider.publicKeyPem(args.keyHandle)
            invoke.resolve(JSObject().apply { put("publicKeyPem", publicKeyPem) })
        } catch (error: Exception) {
            invoke.reject(error.message ?: "Android device public-key lookup failed.")
        }
    }
}
