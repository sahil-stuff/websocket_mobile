import { Redirect } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../src/store';

export default function ProfileIndex() {
  const user = useSelector((state: RootState) => state.auth.user);
  return <Redirect href={`/(tabs)/profile/${user?._id || 'me'}`} />;
}
