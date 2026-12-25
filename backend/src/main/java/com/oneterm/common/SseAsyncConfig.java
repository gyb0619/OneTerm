package com.oneterm.common;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * SSE 异步流式任务执行器配置，使用 Java 21 虚拟线程避免阻塞 Servlet 工作线程。
 */
@Configuration
public class SseAsyncConfig {

    @Bean(name = "sseTaskExecutor", destroyMethod = "close")
    public ExecutorService sseTaskExecutor() {
        return Executors.newVirtualThreadPerTaskExecutor();
    }
}
