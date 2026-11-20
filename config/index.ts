import { defineConfig, type UserConfigExport } from '@tarojs/cli';
import TsconfigPathsPlugin from 'tsconfig-paths-webpack-plugin';
import * as path from 'path';
import devConfig from './dev';
import prodConfig from './prod';
import { WeappRpxCapPlugin } from './rpx-cap';

const { UnifiedWebpackPluginV5 } = require('weapp-tailwindcss/webpack');

// https://taro-docs.jd.com/docs/next/config#defineconfig-辅助函数
export default defineConfig<'webpack5'>(async (merge) => {
  const baseConfig: UserConfigExport<'webpack5'> = {
    projectName: 'my-app',
    date: '2026-6-29',
    designWidth: 375,
    deviceRatio: {
      640: 2.34 / 2,
      750: 1,
      828: 1.81 / 2,
      375: 2 / 1,
    },
    sourceRoot: 'src',
    outputRoot: process.env.TARO_ENV === 'weapp' ? 'dist/weapp' : 'dist',
    plugins: ['@tarojs/plugin-generator'],
    defineConstants: {},
    copy: {
      patterns: [],
      options: {},
    },
    framework: 'react',
    compiler: {
      type: 'webpack5',
      prebundle: {
        enable: false,
      },
    },
    cache: {
      enable: true,
    },
    alias: {
      '@': path.resolve(__dirname, '..', 'src'),
      '@components': path.resolve(__dirname, '..', 'src/components'),
      '@pages': path.resolve(__dirname, '..', 'src/pages'),
      '@store': path.resolve(__dirname, '..', 'src/store'),
      '@utils': path.resolve(__dirname, '..', 'src/utils'),
      '@styles': path.resolve(__dirname, '..', 'src/styles'),
    },
    mini: {
      optimizeMainPackage: {
        enable: true,
      },
      postcss: {
        pxtransform: {
          enable: true,
          config: {
            selectorBlackList: ['nut-'],
          },
        },
        cssModules: {
          enable: false, // 默认为 false，如需使用 css modules 功能，则设为 true
          config: {
            namingPattern: 'module', // 转换模式，取值为 global/module
            generateScopedName: '[name]__[local]___[hash:base64:5]',
          },
        },
      },
      miniCssExtractPluginOption: {
        ignoreOrder: true,
      },
      webpackChain(chain) {
        chain.resolve.plugin('tsconfig-paths').use(TsconfigPathsPlugin);
        chain.plugin('weapp-tailwindcss').use(UnifiedWebpackPluginV5, [{ rem2rpx: true }]);
        // 尺寸大屏封顶：产物里每条 rpx 追加一条 `min(Nrpx, N×系数 px)`，宽屏（折叠屏 / 平板）不再无限放大。
        // ⚠️ 必须晚于 weapp-tailwindcss（见 config/rpx-cap.ts 的注释），别调换顺序
        chain.plugin('weapp-rpx-cap').use(WeappRpxCapPlugin);
        // 修复 NutUI Swipe 等组件 export var 被 webpack5 usedExports 优化剥离的问题
        chain.optimization.usedExports(false);
        chain.module
          .rule('script')
          .use('thread-loader')
          .before('babel-loader')
          .loader('thread-loader')
          .options({
            workers: require('os').cpus().length - 1,
          });
        chain.merge({
          ignoreWarnings: [
            // NutUI 内部 Popup/popup 目录大小写不一致（NutUI 已知问题，Windows 下安全可忽略）
            /nutui-react-taro[/\\]dist[/\\]es[/\\]packages[/\\][Pp]opup/i,
          ],
        });
      },
    },
    h5: {
      publicPath: '/',
      staticDirectory: 'static',
      output: {
        filename: 'js/[name].[hash:8].js',
        chunkFilename: 'js/[name].[chunkhash:8].js',
      },
      miniCssExtractPluginOption: {
        ignoreOrder: true,
        filename: 'css/[name].[hash].css',
        chunkFilename: 'css/[name].[chunkhash].css',
      },
      postcss: {
        autoprefixer: {
          enable: true,
          config: {},
        },
        cssModules: {
          enable: false, // 默认为 false，如需使用 css modules 功能，则设为 true
          config: {
            namingPattern: 'module', // 转换模式，取值为 global/module
            generateScopedName: '[name]__[local]___[hash:base64:5]',
          },
        },
      },
      webpackChain(chain) {
        chain.resolve.plugin('tsconfig-paths').use(TsconfigPathsPlugin);
      },
    },
    rn: {
      appName: 'taroDemo',
      postcss: {
        cssModules: {
          enable: false, // 默认为 false，如需使用 css modules 功能，则设为 true
        },
      },
    },
  };

  if (process.env.NODE_ENV === 'development') {
    // 本地开发构建配置（不混淆压缩）
    return merge({}, baseConfig, devConfig);
  }
  // 生产构建配置（默认开启压缩混淆等）
  return merge({}, baseConfig, prodConfig);
});
