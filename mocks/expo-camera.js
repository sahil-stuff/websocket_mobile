const React = require('react');
const { View } = require('react-native');

exports.Camera = class Camera extends React.Component {
  render() {
    return <View testID="expo-camera-mock" {...this.props} />;
  }
};
exports.CameraType = { front: 1, back: 2 };
exports.FlashMode = { on: 1, off: 2, auto: 3 };
