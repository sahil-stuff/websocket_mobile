const React = require('react');
const { View } = require('react-native');

class MapView extends React.Component {
  render() {
    return <View {...this.props} />;
  }
}

MapView.Marker = class Marker extends React.Component {
  render() {
    return <View {...this.props} />;
  }
};
MapView.Polyline = class Polyline extends React.Component {
  render() { return null; }
};
MapView.Circle = class Circle extends React.Component {
  render() { return null; }
};
MapView.Polygon = class Polygon extends React.Component {
  render() { return null; }
};
MapView.Callout = class Callout extends React.Component {
  render() { return <View {...this.props} />; }
};

module.exports = MapView;
module.exports.default = MapView;
module.exports.Marker = MapView.Marker;
module.exports.Polyline = MapView.Polyline;
module.exports.Circle = MapView.Circle;
module.exports.Polygon = MapView.Polygon;
module.exports.Callout = MapView.Callout;
