import { Text } from 'react-native';
import { ProfileForm } from '@/components/ProfileForm';
import { Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';

// Demo step 1: create a profile.
export default function Onboarding() {
  const { user } = useAuth();
  return (
    <Screen title={`Hi ${user?.name ?? ''}, let's set up your profile`} subtitle="Two minutes now means outfits that fit you. You can change all of this later.">
      <ProfileForm submitLabel="Save and start" onDone={() => {}} />
      <Text style={[s.hint, { marginTop: 12, textAlign: 'center' }]}>Your sizes and photos are only used to style you. You can delete everything in Settings.</Text>
    </Screen>
  );
}
