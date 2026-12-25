package com.oneterm.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oneterm.common.ApiError;
import com.oneterm.common.CurrentUser;
import com.oneterm.common.ErrorCode;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.www.BasicAuthenticationFilter;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            ObjectMapper objectMapper,
            @Autowired(required = false) JdbcTemplate jdbcTemplate
    ) throws Exception {
        CookieCsrfTokenRepository csrfRepository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        CsrfTokenRequestAttributeHandler requestHandler = new CsrfTokenRequestAttributeHandler();
        requestHandler.setCsrfRequestAttributeName(null);

        http
                .headers(headers -> headers
                        .referrerPolicy(rp -> rp.policy(
                                ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN
                        ))
                )
                .csrf(csrf -> csrf
                        .csrfTokenRepository(csrfRepository)
                        .csrfTokenRequestHandler(requestHandler)
                        .ignoringRequestMatchers(request -> {
                            String uri = request.getRequestURI();
                            if (uri != null && (uri.endsWith("/api/auth/login")
                                    || uri.endsWith("/api/auth/register")
                                    || uri.endsWith("/api/auth/demo-load"))) {
                                return true;
                            }
                            if (request.getHeader("X-XSRF-TOKEN") != null) {
                                return false;
                            }
                            Cookie[] cookies = request.getCookies();
                            if (cookies != null) {
                                for (Cookie cookie : cookies) {
                                    String name = cookie.getName();
                                    if ("XSRF-TOKEN".equals(name)
                                            || "ONETERM_SESSION".equals(name)
                                            || "JSESSIONID".equals(name)) {
                                        return false;
                                    }
                                }
                            }
                            return true;
                        })
                )
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED)
                )
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.ERROR).permitAll()
                        .requestMatchers("/api/auth/login", "/api/auth/register", "/api/auth/demo-load").permitAll()
                        .requestMatchers("/api/admin/**").hasRole("ADMIN")
                        .requestMatchers("/api/**").authenticated()
                        .anyRequest().permitAll()
                )
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((request, response, authException) ->
                                writeErrorResponse(response, objectMapper, ErrorCode.UNAUTHORIZED))
                        .accessDeniedHandler((request, response, accessDeniedException) ->
                                writeErrorResponse(response, objectMapper, ErrorCode.FORBIDDEN))
                )
                .addFilterBefore(new ActiveUserStatusFilter(jdbcTemplate), BasicAuthenticationFilter.class)
                .addFilterAfter(new CsrfCookieFilter(), BasicAuthenticationFilter.class);

        return http.build();
    }

    private void writeErrorResponse(
            HttpServletResponse response,
            ObjectMapper objectMapper,
            ErrorCode errorCode
    ) throws IOException {
        response.setStatus(errorCode.getStatus().value());
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        ApiError apiError = new ApiError(errorCode.name(), errorCode.getDefaultMessage());
        response.getWriter().write(objectMapper.writeValueAsString(apiError));
    }

    /**
     * 实时校验会话对应用户的启用状态与最新角色/额度，防止停用或降权后旧 Session 继续越权。
     */
    private static final class ActiveUserStatusFilter extends OncePerRequestFilter {
        private final JdbcTemplate jdbcTemplate;

        private ActiveUserStatusFilter(JdbcTemplate jdbcTemplate) {
            this.jdbcTemplate = jdbcTemplate;
        }

        @Override
        protected void doFilterInternal(
                HttpServletRequest request,
                HttpServletResponse response,
                FilterChain filterChain
        ) throws ServletException, IOException {
            if (jdbcTemplate != null) {
                Authentication auth = SecurityContextHolder.getContext().getAuthentication();
                if (auth != null && auth.isAuthenticated() && auth.getPrincipal() instanceof CurrentUser cu) {
                    List<UserStatusSnapshot> rows = jdbcTemplate.query(
                            "SELECT id, username, role, daily_token_limit, enabled FROM users WHERE id = ?",
                            (rs, rowNum) -> new UserStatusSnapshot(
                                    rs.getLong("id"),
                                    rs.getString("username"),
                                    rs.getString("role"),
                                    rs.getInt("daily_token_limit"),
                                    rs.getInt("enabled") == 1
                            ),
                            cu.id()
                    );
                    if (!rows.isEmpty()) {
                        UserStatusSnapshot latest = rows.get(0);
                        if (!latest.enabled()) {
                            SecurityContextHolder.clearContext();
                            HttpSession session = request.getSession(false);
                            if (session != null) {
                                session.invalidate();
                            }
                        } else if (!latest.role().equalsIgnoreCase(cu.role())
                                || latest.dailyTokenLimit() != cu.dailyTokenLimit()) {
                            CurrentUser refreshedUser = new CurrentUser(
                                    latest.id(),
                                    latest.username(),
                                    latest.role(),
                                    latest.dailyTokenLimit()
                            );
                            UsernamePasswordAuthenticationToken refreshedAuth = new UsernamePasswordAuthenticationToken(
                                    refreshedUser,
                                    null,
                                    List.of(
                                            new SimpleGrantedAuthority("ROLE_" + latest.role().toUpperCase()),
                                            new SimpleGrantedAuthority(latest.role().toUpperCase())
                                    )
                            );
                            SecurityContext context = SecurityContextHolder.createEmptyContext();
                            context.setAuthentication(refreshedAuth);
                            SecurityContextHolder.setContext(context);
                            HttpSession session = request.getSession(false);
                            if (session != null) {
                                session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
                            }
                        }
                    }
                }
            }
            filterChain.doFilter(request, response);
        }
    }

    private record UserStatusSnapshot(
            long id,
            String username,
            String role,
            int dailyTokenLimit,
            boolean enabled
    ) {
    }

    private static final class CsrfCookieFilter extends OncePerRequestFilter {
        @Override
        protected void doFilterInternal(
                HttpServletRequest request,
                HttpServletResponse response,
                FilterChain filterChain
        ) throws ServletException, IOException {
            CsrfToken csrfToken = (CsrfToken) request.getAttribute(CsrfToken.class.getName());
            if (csrfToken != null) {
                csrfToken.getToken();
            }
            filterChain.doFilter(request, response);
        }
    }
}
