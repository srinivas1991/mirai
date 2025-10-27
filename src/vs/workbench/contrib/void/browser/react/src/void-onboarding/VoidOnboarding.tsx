/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Glass Devtools, Inc. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { useEffect, useRef, useState } from 'react';
import { useAccessor, useIsDark, useSettingsState } from '../util/services.js';
import { ChevronRight, ExternalLink } from 'lucide-react';
import { OneClickSwitchButton } from '../void-settings-tsx/Settings.js';
import ErrorBoundary from '../sidebar-tsx/ErrorBoundary.js';
import { isLinux } from '../../../../../../../base/common/platform.js';
import { ColorScheme } from '../../../../../../../platform/theme/common/theme.js';

const OVERRIDE_VALUE = true

export const VoidOnboarding = () => {

	const voidSettingsState = useSettingsState()
	const isOnboardingComplete = voidSettingsState.globalSettings.isOnboardingComplete || OVERRIDE_VALUE

	const isDark = useIsDark()

	return (
		<div className={`@@void-scope ${isDark ? 'dark' : ''}`}>
			<div
				className={`
					fixed top-0 right-0 bottom-0 left-0 width-full z-[99999]
					transition-all duration-1000 ${isOnboardingComplete ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'}
					bg-gradient-to-br from-[#0a0a0a] via-[#0f0f1a] to-[#1a1a2e]
					text-void-fg-1
				`}
				style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
			>
				<ErrorBoundary>
					<VoidOnboardingContent />
				</ErrorBoundary>
			</div>
		</div>
	)
}

const VoidIcon = () => {
	const accessor = useAccessor()
	const themeService = accessor.get('IThemeService')

	const divRef = useRef<HTMLDivElement | null>(null)

	useEffect(() => {
		// void icon style
		const updateTheme = () => {
			try {
				const theme = themeService.getColorTheme().type
				const isDark = theme === ColorScheme.DARK || theme === ColorScheme.HIGH_CONTRAST_DARK
				if (divRef.current) {
					divRef.current.style.maxWidth = '280px'
					divRef.current.style.opacity = '80%'
					divRef.current.style.filter = isDark ? 'drop-shadow(0 0 40px rgba(123, 143, 255, 0.3))' : 'invert(1)' //brightness(.5)
				}
			} catch (error) {
				console.warn('VoidIcon: Error updating theme, using defaults:', error)
				// Fallback styling
				if (divRef.current) {
					divRef.current.style.maxWidth = '280px'
					divRef.current.style.opacity = '80%'
				}
			}
		}
		updateTheme()
		const d = themeService.onDidColorThemeChange(updateTheme)
		return () => d.dispose()
	}, [])

	return <div ref={divRef} className='@@void-void-icon' />
}

const FADE_DURATION_MS = 2000

const FadeIn = ({ children, className, delayMs = 0, durationMs, ...props }: { children: React.ReactNode, delayMs?: number, durationMs?: number, className?: string } & React.HTMLAttributes<HTMLDivElement>) => {

	const [opacity, setOpacity] = useState(0)

	const effectiveDurationMs = durationMs ?? FADE_DURATION_MS

	useEffect(() => {

		const timeout = setTimeout(() => {
			setOpacity(1)
		}, delayMs)

		return () => clearTimeout(timeout)
	}, [setOpacity, delayMs])


	return (
		<div className={className} style={{ opacity, transition: `opacity ${effectiveDurationMs}ms ease-in-out` }} {...props}>
			{children}
		</div>
	)
}

// Onboarding

const PreviousButton = ({ onClick, ...props }: { onClick: () => void } & React.ButtonHTMLAttributes<HTMLButtonElement>) => {
	return (
		<button
			onClick={onClick}
			className="px-6 py-3 rounded-lg text-[#C4B5FD] bg-[#1a1a2e] hover:bg-[#2a2a3e] border border-[#7B8FFF]/30 transition-all duration-200 hover:scale-105 font-medium"
			{...props}
		>
			Back
		</button>
	)
}



const OnboardingPageShell = ({ top, bottom, content, hasMaxWidth = true, className = '', }: {
	top?: React.ReactNode,
	bottom?: React.ReactNode,
	content?: React.ReactNode,
	hasMaxWidth?: boolean,
	className?: string,
}) => {
	return (
		<div className={`h-[80vh] text-lg flex flex-col w-full mx-auto ${hasMaxWidth ? 'max-w-[700px]' : ''} ${className}`}>
			{top && <FadeIn className='w-full mb-auto pt-16'>{top}</FadeIn>}
			{content && <FadeIn className='w-full flex-1 flex items-center justify-center px-4'>{content}</FadeIn>}
			{bottom && <div className='w-full mt-auto pb-8 px-4'>{bottom}</div>}
		</div>
	)
}

const OllamaDownloadOrRemoveModelButton = ({ modelName, isModelInstalled, sizeGb }: { modelName: string, isModelInstalled: boolean, sizeGb: number | false | 'not-known' }) => {
	// for now just link to the ollama download page
	return <a
		href={`https://ollama.com/library/${modelName}`}
		target="_blank"
		rel="noopener noreferrer"
		className="flex items-center justify-center text-void-fg-2 hover:text-void-fg-1"
	>
		<ExternalLink className="w-3.5 h-3.5" />
	</a>

}


const YesNoText = ({ val }: { val: boolean | null }) => {

	return <div
		className={
			val === true ? "text text-emerald-500"
				: val === false ? 'text-rose-600'
					: "text text-amber-300"
		}
	>
		{
			val === true ? "Yes"
				: val === false ? 'No'
					: "Yes*"
		}
	</div>

}



const abbreviateNumber = (num: number): string => {
	if (num >= 1000000) {
		// For millions
		return Math.floor(num / 1000000) + 'M';
	} else if (num >= 1000) {
		// For thousands
		return Math.floor(num / 1000) + 'K';
	} else {
		// For numbers less than 1000
		return num.toString();
	}
}





const PrimaryActionButton = ({ children, className, ringSize, ...props }: { children: React.ReactNode, ringSize?: undefined | 'xl' | 'screen' } & React.ButtonHTMLAttributes<HTMLButtonElement>) => {


	return (
		<button
			type='button'
			className={`
				flex items-center justify-center
				text-black font-semibold
				bg-gradient-to-r from-[#7B8FFF] to-[#8B9FFF]
				hover:from-[#8B9FFF] hover:to-[#9BAFFF]
				gap-2 px-8 py-3 text-base
				rounded-lg shadow-lg shadow-[#7B8FFF]/20
				group transform hover:scale-105
				transition-all duration-300 ease-in-out
				${className}
			`}
			{...props}
		>
			{children}
			<ChevronRight
				className={`
					transition-all duration-300 ease-in-out
					w-5 h-5
					transform
					group-hover:translate-x-1
					group-active:translate-x-1
				`}
			/>
		</button>
	)
}

const VoidOnboardingContent = () => {


	const accessor = useAccessor()
	const voidSettingsService = accessor.get('IVoidSettingsService')
	const voidMetricsService = accessor.get('IMetricsService')

	const voidSettingsState = useSettingsState()

	const [pageIndex, setPageIndex] = useState(0)

	const lastPageButtons = <div className="w-full flex justify-center items-center">
		<div className="flex items-center gap-3">
			<PreviousButton
				onClick={() => { setPageIndex(pageIndex - 1) }}
			/>
			<PrimaryActionButton
				onClick={() => {
					voidSettingsService.setGlobalSetting('isOnboardingComplete', true);
					voidMetricsService.capture('Completed Onboarding', {})
				}}
			>Start Using Mirai</PrimaryActionButton>
		</div>
	</div>

	// reset the page to page 0 if the user redos onboarding
	useEffect(() => {
		if (!voidSettingsState.globalSettings.isOnboardingComplete) {
			setPageIndex(0)
		}
	}, [setPageIndex, voidSettingsState.globalSettings.isOnboardingComplete])


	const contentOfIdx: { [pageIndex: number]: React.ReactNode } = {
		0: <OnboardingPageShell
			content={
				<div className='flex flex-col items-center gap-8'>
					<div className="text-5xl font-bold text-center bg-gradient-to-r from-[#7B8FFF] via-[#8B9FFF] to-[#9BAFFF] bg-clip-text text-transparent leading-tight">
						Welcome to Mirai
					</div>
					<div className="text-xl text-center text-[#C4B5FD] max-w-xl leading-relaxed">
						Your AI-powered code editor with intelligent assistance
					</div>

					{/* Mirai logo/icon */}
					<div className='max-w-sm w-full h-[30vh] mx-auto flex items-center justify-center'>
						{!isLinux && <VoidIcon />}
					</div>

					<FadeIn
						delayMs={1000}
					>
						<PrimaryActionButton
							onClick={() => { setPageIndex(1) }}
						>
							Get Started
						</PrimaryActionButton>
					</FadeIn>

				</div>
			}
		/>,

		1: <OnboardingPageShell
			content={
				<div className="flex flex-col items-center w-full max-w-md mx-auto">
					<div className="text-5xl font-bold text-center bg-gradient-to-r from-[#7B8FFF] via-[#8B9FFF] to-[#9BAFFF] bg-clip-text text-transparent mb-16 leading-tight">
						Settings and Themes
					</div>

					<div className="flex flex-col items-center gap-8 w-full">
						<h4 className="text-[#C4B5FD] text-lg font-normal text-center">Transfer your settings from an existing editor?</h4>
						<div className="w-full space-y-4">
							<OneClickSwitchButton className='w-full px-6 py-4 bg-[#1a1a2e] hover:bg-[#2a2a3e] border border-[#7B8FFF]/30 rounded-lg transition-all duration-200 hover:border-[#8B9FFF]/50 text-[#C4B5FD] font-medium' fromEditor="VS Code" />
							<OneClickSwitchButton className='w-full px-6 py-4 bg-[#1a1a2e] hover:bg-[#2a2a3e] border border-[#7B8FFF]/30 rounded-lg transition-all duration-200 hover:border-[#8B9FFF]/50 text-[#C4B5FD] font-medium' fromEditor="Cursor" />
							<OneClickSwitchButton className='w-full px-6 py-4 bg-[#1a1a2e] hover:bg-[#2a2a3e] border border-[#7B8FFF]/30 rounded-lg transition-all duration-200 hover:border-[#8B9FFF]/50 text-[#C4B5FD] font-medium' fromEditor="Windsurf" />
						</div>
					</div>
				</div>
			}
			bottom={lastPageButtons}
		/>,
	}


	return <div key={pageIndex} className="w-full h-[80vh] text-left mx-auto flex flex-col items-center justify-center">
		<ErrorBoundary>
			{contentOfIdx[pageIndex]}
		</ErrorBoundary>
	</div>

}
