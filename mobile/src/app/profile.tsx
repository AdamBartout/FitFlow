import { router } from 'expo-router';
import { ProfileForm } from '@/components/ProfileForm';
import { Button, Screen } from '@/components/ui';

export default function EditProfile() {
  return (
    <Screen title="Edit profile" right={<Button small kind="ghost" label="Close" onPress={() => router.back()} />}>
      <ProfileForm submitLabel="Save changes" onDone={() => router.back()} />
    </Screen>
  );
}
