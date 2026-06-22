# MediaPipe Gesture Timeline

一个使用 MediaPipe Hands 将单手张合映射到 `video.currentTime` 的网页交互原型。

MediaPipe 项目参考：[google-ai-edge/mediapipe](https://github.com/google-ai-edge/mediapipe)。

## 运行

```bash
npm run dev
```

然后打开 <http://127.0.0.1:4188>，允许摄像头权限。

视频不会自动播放，也不会循环播放；页面只根据手势实时写入 `currentTime`，并将时间轴追帧限制在略快于原片的速度，让揉成纸团的过程慢慢展开。
