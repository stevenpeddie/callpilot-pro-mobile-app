import { zodResolver } from '@hookform/resolvers/zod';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { AlertCircle, Lock } from 'lucide-react-native';
import React from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '../../components/ui/AppButton';
import { AppInput } from '../../components/ui/AppInput';
import { AppText } from '../../components/ui/AppText';
import { BrandBorder } from '../../components/ui/BrandBorder';
import { useAuthStore } from '../../store/authStore';
import { ACCENT, colors, fontFamily, radius, spacing } from '../../theme';
import { LoginFormValues, loginSchema } from '../../utils/validators';

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { login, isLoading, error, clearError } = useAuthStore();

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async ({ email, password }) => {
    const result = await login(email, password);
    if (result === 'otp') {
      router.push('/(auth)/verify-otp');
    } else if (result === 'signedIn') {
      router.replace('/(tabs)/calls');
    }
  });

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior="padding"
    >
      <View style={{ paddingTop: insets.top }}>
        <BrandBorder />
      </View>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          { paddingTop: 56, paddingBottom: insets.bottom + spacing.xxl },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Image
          source={require('../../../assets/images/logo-mark.png')}
          style={styles.logoImage}
          contentFit="contain"
        />
        <AppText variant="screenTitle" align="center" style={styles.title}>
          Welcome Back
        </AppText>
        <AppText variant="body" align="center" style={styles.subtitle}>
          Sign in to your CallPilot business line.
        </AppText>

        <View>
        <Controller
          control={control}
          name="email"
          render={({ field: { value, onChange, onBlur } }) => (
            <AppInput
              label="Work Email"
              value={value}
              onChangeText={(t) => {
                clearError();
                onChange(t);
              }}
              onBlur={onBlur}
              placeholder="name@company.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              error={errors.email?.message}
              containerStyle={styles.field}
            />
          )}
        />
        <Controller
          control={control}
          name="password"
          render={({ field: { value, onChange, onBlur } }) => (
            <AppInput
              label="Password"
              value={value}
              onChangeText={(t) => {
                clearError();
                onChange(t);
              }}
              onBlur={onBlur}
              placeholder="Enter your password"
              isPassword
              autoCapitalize="none"
              error={errors.password?.message}
              containerStyle={styles.field}
            />
          )}
        />

        {error ? (
          <View style={styles.authError} accessibilityLiveRegion="assertive">
            <AlertCircle size={18} color={ACCENT.red} />
            <AppText variant="bodyMedium" style={styles.authErrorText}>
              {error}
            </AppText>
          </View>
        ) : null}

        <AppButton
          label="Sign In"
          onPress={() => void onSubmit()}
          variant="primary"
          fullWidth
          loading={isLoading}
          style={styles.signIn}
        />
        </View>

        <View style={styles.hintRow}>
          <Lock size={18} color={ACCENT.mint} />
          <AppText style={styles.hintText}>
            The first time you sign in on this device, we send you a 6-digit code.
          </AppText>
        </View>

        <View style={styles.footer}>
          <AppText style={styles.footerText} align="center">
            Same login as the CallPilot web app.
          </AppText>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: colors.white,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.xxl,
  },
  logoImage: {
    width: 76,
    height: 76,
    alignSelf: 'center',
  },
  title: {
    marginTop: spacing.md,
  },
  subtitle: {
    marginTop: 4,
    marginBottom: spacing.xxl,
  },
  field: {
    marginBottom: spacing.lg,
  },
  authError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: ACCENT.red,
  },
  authErrorText: {
    flex: 1,
  },
  signIn: {
    marginTop: spacing.xs,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.xl,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
  },
  hintText: {
    flex: 1,
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 18,
  },
  footer: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingTop: spacing.xxxl,
  },
  footerText: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 18,
  },
});
