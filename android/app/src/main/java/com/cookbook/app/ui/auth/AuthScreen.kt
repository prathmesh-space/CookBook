package com.cookbook.app.ui.auth

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.cookbook.app.auth.AuthUiState
import com.cookbook.app.ui.components.CookBookPotIcon
import com.cookbook.app.ui.components.PastoralLedgerCard
import com.cookbook.app.ui.components.PastoralTextField
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.components.scrollRibbon
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors

@Composable
fun AuthScreen(
    authState: AuthUiState,
    onSignInWithEmail: (email: String, password: String) -> Unit,
    onSignUpWithEmail: (email: String, password: String, displayName: String?) -> Unit,
    onContinueWithGoogle: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val typography = LocalPastoralTypography.current
    var isSignUp by rememberSaveable { mutableStateOf(false) }
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var displayName by rememberSaveable { mutableStateOf("") }

    val signedOut = authState as? AuthUiState.SignedOut
    val isSubmitting = signedOut?.isSubmitting == true

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .scrollRibbon()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            CookBookPotIcon(sizeDp = 28.dp)
            Column {
                BasicText(
                    text = if (isSignUp) "Join CookBook" else "Sign in to CookBook",
                    style = typography.displayTitle,
                )
                BasicText(
                    text = "Access your Cookbook, Meal Planner, and Grocery List anywhere.",
                    style = typography.bodyMuted,
                )
            }
        }

        if (!signedOut?.errorMessage.isNullOrBlank()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(PastoralColors.Crimson, RoundedCornerShape(2.dp))
                    .border(2.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
                    .padding(12.dp),
            ) {
                BasicText(
                    text = signedOut?.errorMessage.orEmpty(),
                    style = typography.body.copy(
                        color = PastoralColors.ParchmentHi,
                        fontWeight = FontWeight.SemiBold,
                    ),
                )
            }
        }

        if (!signedOut?.infoMessage.isNullOrBlank()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(PastoralColors.SageTint, RoundedCornerShape(2.dp))
                    .border(2.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
                    .padding(12.dp),
            ) {
                BasicText(
                    text = signedOut?.infoMessage.orEmpty(),
                    style = typography.body.copy(
                        color = PastoralColors.Ink,
                        fontWeight = FontWeight.SemiBold,
                    ),
                )
            }
        }

        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (isSignUp) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        BasicText("Display name (optional)", style = typography.displayLabel)
                        PastoralTextField(
                            value = displayName,
                            onValueChange = { displayName = it },
                            placeholder = "Chef Mae",
                        )
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    BasicText("Email", style = typography.displayLabel)
                    PastoralTextField(
                        value = email,
                        onValueChange = { email = it },
                        placeholder = "you@example.com",
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                    )
                }

                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    BasicText("Password", style = typography.displayLabel)
                    PastoralTextField(
                        value = password,
                        onValueChange = { password = it },
                        placeholder = "At least 6 characters",
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        visualTransformation = PasswordVisualTransformation(),
                    )
                }

                Spacer(modifier = Modifier.height(4.dp))

                PixelKeycap(
                    onClick = {
                        if (isSignUp) {
                            onSignUpWithEmail(email, password, displayName)
                        } else {
                            onSignInWithEmail(email, password)
                        }
                    },
                    enabled = !isSubmitting,
                    containerColor = PastoralColors.Amber,
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    BasicText(
                        text = when {
                            isSubmitting -> "Working..."
                            isSignUp -> "Create account"
                            else -> "Sign in"
                        },
                        style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                    )
                }

                PixelKeycap(
                    onClick = onContinueWithGoogle,
                    enabled = !isSubmitting,
                    containerColor = PastoralColors.ParchmentHi,
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    BasicText(
                        text = "Continue with Google",
                        style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                    )
                }

                PixelKeycap(
                    onClick = { isSignUp = !isSignUp },
                    enabled = !isSubmitting,
                    containerColor = PastoralColors.Honey,
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    BasicText(
                        text = if (isSignUp) {
                            "Already have an account? Sign in"
                        } else {
                            "New to CookBook? Create an account"
                        },
                        style = typography.body.copy(fontWeight = FontWeight.SemiBold),
                    )
                }
            }
        }
    }
}
