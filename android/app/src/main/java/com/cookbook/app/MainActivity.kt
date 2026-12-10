package com.cookbook.app

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.cookbook.app.auth.AuthUiState
import com.cookbook.app.ui.shell.CookBookShell
import com.cookbook.app.ui.theme.PastoralLedgerTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {

    private val container by lazy { (application as CookBookApplication).container }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        lifecycleScope.launch {
            container.authController.initialize()
            handleIncomingIntent(intent)
        }

        setContent {
            PastoralLedgerTheme {
                val authState by container.authController.uiState.collectAsStateWithLifecycle()
                val navState by container.navStateHolder.state.collectAsStateWithLifecycle()
                val isSignedIn = authState is AuthUiState.SignedIn

                LaunchedEffect(isSignedIn) {
                    if (isSignedIn) {
                        container.navStateHolder.onAuthCompleted()
                    }
                }

                CookBookShell(
                    authState = authState,
                    navState = navState,
                    onNavigate = { destination ->
                        container.navStateHolder.navigateTo(destination, isSignedIn)
                    },
                    onToggleMoreSheet = { container.navStateHolder.toggleMoreSheet() },
                    onCloseMoreSheet = { container.navStateHolder.closeMoreSheet() },
                    onSignInWithEmail = { email, password ->
                        lifecycleScope.launch {
                            container.authController.signInWithEmail(email, password)
                        }
                    },
                    onSignUpWithEmail = { email, password, displayName ->
                        lifecycleScope.launch {
                            container.authController.signUpWithEmail(email, password, displayName)
                        }
                    },
                    onContinueWithGoogle = {
                        lifecycleScope.launch {
                            val oauthUrl = container.authController.buildGoogleOAuthUrl()
                            CustomTabsIntent.Builder()
                                .build()
                                .launchUrl(this@MainActivity, Uri.parse(oauthUrl))
                        }
                    },
                    onSignOut = {
                        lifecycleScope.launch {
                            container.authController.signOut()
                        }
                    },
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        lifecycleScope.launch {
            handleIncomingIntent(intent)
        }
    }

    private suspend fun handleIncomingIntent(intent: Intent?) {
        val data = intent?.dataString ?: return
        container.authController.handleDeepLink(data)
    }
}
